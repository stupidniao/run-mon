import type { ParsedTrack, TrackPoint, TrackSegment } from '@runmon/core';
import { splitTrack } from '@runmon/geo-engine';
import { XMLParser, XMLValidator } from 'fast-xml-parser';

/** Maximum accepted GPX source size in bytes, checked before decoding. */
export const MAX_GPX_BYTES = 20 * 1024 * 1024;

/** Maximum number of track points accepted from one document. */
export const MAX_TRACK_POINTS = 100_000;

const PREDEFINED_ENTITIES = new Set(['amp', 'lt', 'gt', 'quot', 'apos']);
const DECIMAL_COORDINATE_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
const TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:\d{2})$/;

interface OrderedNode {
  readonly [key: string]: unknown;
}

interface ParsedElement {
  readonly tagName: string;
  readonly localName: string;
  readonly children: readonly unknown[];
  readonly attributes: ReadonlyMap<string, string>;
}

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  processEntities: false,
  ignoreDeclaration: true,
  preserveOrder: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  allowBooleanAttributes: false,
});

export function parseGpx(bytes: Uint8Array): ParsedTrack {
  if (bytes.byteLength > MAX_GPX_BYTES) {
    throw new Error('GPX 文件超过 20 MiB 上限');
  }

  let xml: string;
  try {
    xml = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error('GPX XML 格式无效：无法按 UTF-8 解码');
  }

  if (xml.trim().length === 0) {
    throw new Error('GPX XML 格式无效：文档为空');
  }

  assertSafeXml(xml);
  assertDocumentEnvelope(xml);
  assertValidXmlSyntax(xml);

  const parsed: unknown = xmlParser.parse(xml);
  const root = readRootElement(parsed);

  const sourceSegments: TrackPoint[][] = [];
  let pointCount = 0;

  for (const trackElement of childrenNamed(root, 'trk')) {
    for (const segmentElement of childrenNamed(trackElement, 'trkseg')) {
      const points: TrackPoint[] = [];
      for (const pointElement of childrenNamed(segmentElement, 'trkpt')) {
        pointCount += 1;
        if (pointCount > MAX_TRACK_POINTS) {
          throw new Error('GPX 轨迹点超过 100000 上限');
        }
        points.push(readTrackPoint(pointElement));
      }
      sourceSegments.push(points);
    }
  }

  if (pointCount === 0) {
    if (hasChildNamed(root, 'rte') || hasChildNamed(root, 'wpt')) {
      throw new Error('不支持的 GPX 文件：仅包含路线或航点');
    }
    throw new Error('没有可回放的连续轨迹段');
  }

  const sections = splitTrack(sourceSegments);
  if (!sections.some(hasDistinctPositions)) {
    throw new Error('没有可回放的连续轨迹段');
  }

  const allPoints = sourceSegments.flat();
  const firstPoint = allPoints[0]!;
  let timingMode: ParsedTrack['timingMode'] = 'recorded';
  let previousTimestamp: number | null = null;

  for (const point of allPoints) {
    if (
      point.timestampMs === null ||
      (previousTimestamp !== null && point.timestampMs <= previousTimestamp)
    ) {
      timingMode = 'distance';
      break;
    }
    previousTimestamp = point.timestampMs;
  }

  let durationMs: number | null = null;
  if (timingMode === 'recorded') {
    const lastPoint = allPoints[allPoints.length - 1]!;
    durationMs = lastPoint.timestampMs! - firstPoint.timestampMs!;
  }

  return {
    name: readTrackName(root),
    segments: sourceSegments,
    timingMode,
    startedAtMs: firstPoint.timestampMs,
    durationMs,
    parserVersion: 1,
  };
}

function assertSafeXml(xml: string): void {
  let index = 0;

  while (index < xml.length) {
    const tagStart = xml.indexOf('<', index);
    if (tagStart === -1) {
      assertSupportedEntityReferences(xml.slice(index));
      break;
    }

    assertSupportedEntityReferences(xml.slice(index, tagStart));

    if (xml.startsWith('<!--', tagStart)) {
      const commentEnd = xml.indexOf('-->', tagStart + 4);
      if (commentEnd === -1) return;
      index = commentEnd + 3;
      continue;
    }

    if (xml.startsWith('<![CDATA[', tagStart)) {
      const cdataEnd = xml.indexOf(']]>', tagStart + 9);
      if (cdataEnd === -1) return;
      index = cdataEnd + 3;
      continue;
    }

    if (xml.startsWith('<?', tagStart)) {
      const instructionEnd = xml.indexOf('?>', tagStart + 2);
      if (instructionEnd === -1) return;
      index = instructionEnd + 2;
      continue;
    }

    const declarationStart = xml.slice(tagStart, tagStart + 9);
    if (/^<!doctype/i.test(declarationStart) || /^<!entity/i.test(declarationStart)) {
      throw new Error('GPX 不允许 DOCTYPE 或实体声明');
    }

    const tagEnd = xml.indexOf('>', tagStart + 1);
    if (tagEnd === -1) return;
    assertSupportedEntityReferences(xml.slice(tagStart, tagEnd + 1));
    index = tagEnd + 1;
  }
}

/**
 * fast-xml-parser's validator accepts trailing character data after the root
 * element, so enforce a single document envelope before trusting its tree.
 */
function assertDocumentEnvelope(xml: string): void {
  let index = 0;
  let depth = 0;
  let rootClosed = false;

  while (index < xml.length) {
    if (depth === 0) {
      while (index < xml.length && isXmlWhitespace(xml[index]!)) index += 1;
      if (index >= xml.length) break;
    }

    if (xml.startsWith('<!--', index)) {
      const commentEnd = xml.indexOf('-->', index + 4);
      if (commentEnd === -1) return;
      index = commentEnd + 3;
      continue;
    }

    if (xml.startsWith('<?', index)) {
      const instructionEnd = xml.indexOf('?>', index + 2);
      if (instructionEnd === -1) return;
      index = instructionEnd + 2;
      continue;
    }

    if (rootClosed) {
      throw new Error('GPX XML 格式无效：根元素之后存在额外内容');
    }

    if (xml.startsWith('<![CDATA[', index)) {
      if (depth === 0) {
        throw new Error('GPX XML 格式无效：CDATA 不能出现在根元素之外');
      }
      const cdataEnd = xml.indexOf(']]>', index + 9);
      if (cdataEnd === -1) return;
      index = cdataEnd + 3;
      continue;
    }

    if (xml[index] !== '<') {
      if (depth === 0) {
        throw new Error('GPX XML 格式无效：根元素之外存在文本');
      }
      const nextTag = xml.indexOf('<', index);
      index = nextTag === -1 ? xml.length : nextTag;
      continue;
    }

    const tagEnd = findTagEnd(xml, index);
    if (tagEnd === -1) return;
    const tagContent = xml.slice(index + 1, tagEnd).trimEnd();

    if (tagContent.startsWith('!')) {
      throw new Error('GPX XML 格式无效：不支持的声明');
    }

    if (tagContent.startsWith('/')) {
      depth -= 1;
      if (depth < 0) {
        throw new Error('GPX XML 格式无效：多余的结束标签');
      }
      rootClosed = depth === 0;
    } else if (tagContent.endsWith('/')) {
      // Self-closing element contributes no depth. Only valid as the root here
      // when depth is zero; the XML validator handles mismatched structures.
      rootClosed = depth === 0;
    } else {
      depth += 1;
    }

    index = tagEnd + 1;
  }

  if (!rootClosed || depth !== 0) {
    throw new Error('GPX XML 格式无效：文档结构不完整');
  }
}

function isXmlWhitespace(character: string): boolean {
  return character === ' ' || character === '\t' || character === '\n' || character === '\r';
}

function findTagEnd(xml: string, tagStart: number): number {
  let quote: string | null = null;

  for (let index = tagStart + 1; index < xml.length; index += 1) {
    const character = xml[index]!;
    if (quote !== null) {
      if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }
    if (character === '>') return index;
  }

  return -1;
}

function assertSupportedEntityReferences(text: string): void {
  let ampersand = text.indexOf('&');
  while (ampersand !== -1) {
    const semicolon = text.indexOf(';', ampersand + 1);
    if (semicolon === -1) {
      throw new Error('GPX 包含不支持的实体引用');
    }

    const reference = text.slice(ampersand + 1, semicolon);
    if (!isSupportedEntityReference(reference)) {
      throw new Error('GPX 包含不支持的实体引用');
    }

    ampersand = text.indexOf('&', semicolon + 1);
  }
}

function isSupportedEntityReference(reference: string): boolean {
  if (PREDEFINED_ENTITIES.has(reference)) return true;

  if (/^#\d{1,7}$/.test(reference)) {
    return isXmlCodePoint(Number(reference.slice(1)));
  }

  if (/^#x[0-9a-fA-F]{1,6}$/.test(reference)) {
    return isXmlCodePoint(Number.parseInt(reference.slice(2), 16));
  }

  return false;
}

function isXmlCodePoint(codePoint: number): boolean {
  return (
    Number.isInteger(codePoint) &&
    codePoint > 0 &&
    codePoint <= 0x10ffff &&
    (codePoint < 0xd800 || codePoint > 0xdfff)
  );
}

function assertValidXmlSyntax(xml: string): void {
  const validation = XMLValidator.validate(xml, { allowBooleanAttributes: false });
  if (validation !== true) {
    throw new Error(`GPX XML 格式无效：${validation.err.msg}`);
  }
}

function readRootElement(parsed: unknown): ParsedElement {
  const topLevelElements = Array.isArray(parsed)
    ? parsed.map(toElement).filter((element): element is ParsedElement => element !== null)
    : [];

  if (topLevelElements.length !== 1) {
    throw new Error('GPX XML 格式无效：文档必须包含且只包含一个根元素');
  }

  const root = topLevelElements[0]!;
  if (root.localName !== 'gpx') {
    throw new Error('不支持的 GPX 文件：根元素不是 gpx');
  }
  return root;
}

function toElement(node: unknown): ParsedElement | null {
  if (typeof node !== 'object' || node === null || Array.isArray(node)) return null;

  const record = node as OrderedNode;
  for (const [tagName, value] of Object.entries(record)) {
    if (tagName === ':@' || tagName.startsWith('#') || tagName.startsWith('?')) continue;
    if (tagName.startsWith('!') || !Array.isArray(value)) continue;

    return {
      tagName,
      localName: localNameOf(tagName),
      children: value,
      attributes: readAttributes(record[':@']),
    };
  }

  return null;
}

function readAttributes(rawAttributes: unknown): ReadonlyMap<string, string> {
  const attributes = new Map<string, string>();
  if (typeof rawAttributes !== 'object' || rawAttributes === null || Array.isArray(rawAttributes)) {
    return attributes;
  }

  for (const [rawName, rawValue] of Object.entries(rawAttributes)) {
    if (typeof rawValue !== 'string') continue;
    const name = rawName.startsWith('@_') ? rawName.slice(2) : rawName;
    const localName = localNameOf(name);
    if (!attributes.has(localName)) {
      attributes.set(localName, decodeXmlEntities(rawValue));
    }
  }

  return attributes;
}

function localNameOf(tagName: string): string {
  const colon = tagName.indexOf(':');
  return colon === -1 ? tagName : tagName.slice(colon + 1);
}

function childElements(element: ParsedElement): ParsedElement[] {
  const children: ParsedElement[] = [];
  for (const child of element.children) {
    const parsedChild = toElement(child);
    if (parsedChild !== null) children.push(parsedChild);
  }
  return children;
}

function childrenNamed(element: ParsedElement, localName: string): ParsedElement[] {
  return childElements(element).filter((child) => child.localName === localName);
}

function hasChildNamed(element: ParsedElement, localName: string): boolean {
  return childElements(element).some((child) => child.localName === localName);
}

function findChildNamed(element: ParsedElement, localName: string): ParsedElement | null {
  for (const child of childElements(element)) {
    if (child.localName === localName) return child;
  }
  return null;
}

function readChildText(element: ParsedElement, localName: string): string | null {
  const child = findChildNamed(element, localName);
  return child === null ? null : readElementText(child);
}

function readElementText(element: ParsedElement): string | null {
  let text = '';
  let found = false;

  for (const child of element.children) {
    if (typeof child !== 'object' || child === null || Array.isArray(child)) continue;
    const value = (child as OrderedNode)['#text'];
    if (typeof value === 'string') {
      text += value;
      found = true;
    }
  }

  return found ? decodeXmlEntities(text) : null;
}

function readTrackName(root: ParsedElement): string | null {
  const metadata = findChildNamed(root, 'metadata');
  const firstTrack = findChildNamed(root, 'trk');
  const candidates = [
    metadata === null ? null : readChildText(metadata, 'name'),
    readChildText(root, 'name'),
    firstTrack === null ? null : readChildText(firstTrack, 'name'),
  ];

  for (const candidate of candidates) {
    if (candidate === null) continue;
    const name = candidate.trim();
    if (name.length > 0) return name;
  }

  return null;
}

function readTrackPoint(element: ParsedElement): TrackPoint {
  return {
    latitude: readCoordinate(element, 'lat', -90, 90, '纬度'),
    longitude: readCoordinate(element, 'lon', -180, 180, '经度'),
    timestampMs: readTimestamp(element),
  };
}

function readCoordinate(
  element: ParsedElement,
  attributeName: string,
  minimum: number,
  maximum: number,
  label: string,
): number {
  const rawValue = element.attributes.get(attributeName);
  if (rawValue === undefined) {
    throw new Error(`GPX 轨迹点${label}无效`);
  }

  const text = rawValue.trim();
  if (!DECIMAL_COORDINATE_PATTERN.test(text)) {
    throw new Error(`GPX 轨迹点${label}无效`);
  }

  const value = Number(text);
  if (!Number.isFinite(value) || value < minimum || value > maximum) {
    throw new Error(`GPX 轨迹点${label}无效`);
  }

  return value;
}

function readTimestamp(element: ParsedElement): number | null {
  const timeElement = findChildNamed(element, 'time');
  if (timeElement === null) return null;

  const text = readElementText(timeElement);
  if (text === null) return null;
  return parseTimestamp(text.trim());
}

function parseTimestamp(text: string): number | null {
  const match = TIMESTAMP_PATTERN.exec(text);
  if (match === null) return null;

  const year = Number(match[1]!);
  const month = Number(match[2]!);
  const day = Number(match[3]!);
  const hour = Number(match[4]!);
  const minute = Number(match[5]!);
  const second = Number(match[6]!);
  const fraction = match[7];
  const zone = match[8]!;

  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  if (hour > 23 || minute > 59 || second > 59) return null;

  let offsetMs = 0;
  if (zone !== 'Z') {
    const offsetHours = Number(zone.slice(1, 3));
    const offsetMinutes = Number(zone.slice(4, 6));
    if (offsetHours > 23 || offsetMinutes > 59) return null;
    const direction = zone.startsWith('-') ? -1 : 1;
    offsetMs = direction * (offsetHours * 60 + offsetMinutes) * 60_000;
  }

  const milliseconds = fraction === undefined ? 0 : Number((fraction + '000').slice(0, 3));
  const days = daysFromCivil(year, month, day);

  return (
    days * 86_400_000 +
    hour * 3_600_000 +
    minute * 60_000 +
    second * 1_000 +
    milliseconds -
    offsetMs
  );
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function daysFromCivil(year: number, month: number, day: number): number {
  const adjustedYear = year - (month <= 2 ? 1 : 0);
  const era = Math.floor(adjustedYear / 400);
  const yearOfEra = adjustedYear - era * 400;
  const dayOfYear = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const dayOfEra =
    yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146_097 + dayOfEra - 719_468;
}

function hasDistinctPositions(segment: TrackSegment): boolean {
  for (let index = 1; index < segment.length; index += 1) {
    const previous = segment[index - 1]!;
    const current = segment[index]!;
    if (previous.latitude !== current.latitude || previous.longitude !== current.longitude) {
      return true;
    }
  }
  return false;
}

function decodeXmlEntities(text: string): string {
  return text.replace(
    /&(amp|lt|gt|quot|apos|#\d{1,7}|#x[0-9a-fA-F]{1,6});/g,
    (match: string, reference: string): string => {
      switch (reference) {
        case 'amp':
          return '&';
        case 'lt':
          return '<';
        case 'gt':
          return '>';
        case 'quot':
          return '"';
        case 'apos':
          return "'";
        default:
          break;
      }

      if (reference.startsWith('#x')) {
        return String.fromCodePoint(Number.parseInt(reference.slice(2), 16));
      }
      if (reference.startsWith('#')) {
        return String.fromCodePoint(Number(reference.slice(1)));
      }
      return match;
    },
  );
}
