import type { ParsedTrack, TrackPoint, TrackSegment } from '@runmon/core';
import { splitTrack } from '@runmon/geo-engine';
import { XMLParser, XMLValidator } from 'fast-xml-parser';

/** Maximum accepted GPX source size in bytes, checked before decoding. */
export const MAX_GPX_BYTES = 20 * 1024 * 1024;

/** Maximum number of track points accepted from one document. */
export const MAX_TRACK_POINTS = 100_000;

const GPX_NAMESPACE_1_0 = 'http://www.topografix.com/GPX/1/0';
const GPX_NAMESPACE_1_1 = 'http://www.topografix.com/GPX/1/1';
const XML_NAMESPACE = 'http://www.w3.org/XML/1998/namespace';
const CDATA_PROPERTY_NAME = '#cdata';
const PREDEFINED_ENTITIES = new Set(['amp', 'lt', 'gt', 'quot', 'apos']);
const DECIMAL_COORDINATE_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
const TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:\d{2})$/;

interface OrderedNode {
  readonly [key: string]: unknown;
}

interface TextPart {
  readonly kind: 'text' | 'cdata';
  readonly value: string;
}

interface RawAttribute {
  readonly qualifiedName: string;
  readonly prefix: string | null;
  readonly localName: string;
  readonly value: string;
}

interface RawElement {
  readonly tagName: string;
  readonly prefix: string | null;
  readonly localName: string;
  readonly attributes: readonly RawAttribute[];
  readonly children: readonly unknown[];
}

interface ParsedElement {
  readonly namespaceUri: string | null;
  readonly localName: string;
  readonly isGpx: boolean;
  readonly attributes: ReadonlyMap<string, string>;
  readonly children: readonly ParsedElement[];
  readonly textParts: readonly TextPart[];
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
  cdataPropName: CDATA_PROPERTY_NAME,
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

  assertLegalXmlCharacters(xml);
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
  if (!sections.some(hasPositiveGeometry)) {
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

/**
 * Enforces the XML 1.0 Fifth Edition `Char` production on decoded literal
 * characters. Numeric references are checked with the same predicate.
 */
function assertLegalXmlCharacters(xml: string): void {
  for (const character of xml) {
    const codePoint = character.codePointAt(0)!;
    if (!isXmlChar(codePoint)) {
      throw new Error('GPX XML 格式无效：包含 XML 1.0 不允许的字符');
    }
  }
}

function isXmlChar(codePoint: number): boolean {
  return (
    codePoint === 0x9 ||
    codePoint === 0xa ||
    codePoint === 0xd ||
    (codePoint >= 0x20 && codePoint <= 0xd7ff) ||
    (codePoint >= 0xe000 && codePoint <= 0xfffd) ||
    (codePoint >= 0x10000 && codePoint <= 0x10ffff)
  );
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
    return isXmlChar(Number(reference.slice(1)));
  }

  if (/^#x[0-9a-fA-F]{1,6}$/.test(reference)) {
    return isXmlChar(Number.parseInt(reference.slice(2), 16));
  }

  return false;
}

function assertValidXmlSyntax(xml: string): void {
  const validation = XMLValidator.validate(xml, { allowBooleanAttributes: false });
  if (validation !== true) {
    throw new Error(`GPX XML 格式无效：${validation.err.msg}`);
  }
}

function readRootElement(parsed: unknown): ParsedElement {
  const topLevelElements = Array.isArray(parsed)
    ? parsed.map(toRawElement).filter((element): element is RawElement => element !== null)
    : [];

  if (topLevelElements.length !== 1) {
    throw new Error('GPX XML 格式无效：文档必须包含且只包含一个根元素');
  }

  const rawRoot = topLevelElements[0]!;
  const rootBindings = applyNamespaceBindings(rawRoot.attributes, new Map());
  const rootNamespace = resolveElementNamespace(rawRoot.prefix, rootBindings);

  if (rootNamespace !== null && !isGpxNamespace(rootNamespace)) {
    throw new Error('不支持的 GPX 文件：根元素命名空间不是 GPX');
  }

  // A root element in no namespace keeps namespace-free legacy files working.
  // Explicit foreign namespaces are never accepted as GPX.
  const compatibilityMode = rootNamespace === null;
  const root = buildElement(rawRoot, new Map(), compatibilityMode);

  if (!root.isGpx || root.localName !== 'gpx') {
    throw new Error('不支持的 GPX 文件：根元素不是 gpx');
  }

  return root;
}

function buildElement(
  rawElement: RawElement,
  parentBindings: ReadonlyMap<string, string>,
  compatibilityMode: boolean,
): ParsedElement {
  const bindings = applyNamespaceBindings(rawElement.attributes, parentBindings);
  const namespaceUri = resolveElementNamespace(rawElement.prefix, bindings);
  const isGpx =
    isGpxNamespace(namespaceUri) ||
    (compatibilityMode && rawElement.prefix === null && namespaceUri === null);

  const attributes = new Map<string, string>();
  for (const attribute of rawElement.attributes) {
    if (attribute.qualifiedName === 'xmlns' || attribute.prefix === 'xmlns') continue;

    if (attribute.prefix !== null) {
      const uri = bindings.get(attribute.prefix);
      if (attribute.prefix !== 'xml' && (uri === undefined || uri === '')) {
        throw new Error('GPX XML 格式无效：未绑定的命名空间前缀');
      }
      continue;
    }

    if (!attributes.has(attribute.localName)) {
      attributes.set(attribute.localName, decodeXmlEntities(attribute.value));
    }
  }

  const children: ParsedElement[] = [];
  const textParts: TextPart[] = [];

  for (const child of rawElement.children) {
    const rawChild = toRawElement(child);
    if (rawChild !== null) {
      children.push(buildElement(rawChild, bindings, compatibilityMode));
      continue;
    }

    const textPart = toTextPart(child);
    if (textPart !== null) textParts.push(textPart);
  }

  return {
    namespaceUri,
    localName: rawElement.localName,
    isGpx,
    attributes,
    children,
    textParts,
  };
}

function applyNamespaceBindings(
  attributes: readonly RawAttribute[],
  parentBindings: ReadonlyMap<string, string>,
): ReadonlyMap<string, string> {
  let bindings: ReadonlyMap<string, string> = parentBindings;
  let mutableBindings: Map<string, string> | null = null;

  for (const attribute of attributes) {
    const isDefaultDeclaration = attribute.qualifiedName === 'xmlns';
    const isPrefixedDeclaration = attribute.prefix === 'xmlns';
    if (!isDefaultDeclaration && !isPrefixedDeclaration) continue;

    if (mutableBindings === null) {
      mutableBindings = new Map(parentBindings);
      bindings = mutableBindings;
    }

    const uri = decodeXmlEntities(attribute.value);

    if (isDefaultDeclaration) {
      mutableBindings.set('', uri);
    } else {
      if (attribute.localName.length === 0 || uri.length === 0) {
        throw new Error('GPX XML 格式无效：无效的命名空间声明');
      }
      mutableBindings.set(attribute.localName, uri);
    }
  }

  return bindings;
}

function resolveElementNamespace(
  prefix: string | null,
  bindings: ReadonlyMap<string, string>,
): string | null {
  if (prefix === null) {
    const defaultNamespace = bindings.get('');
    return defaultNamespace === undefined || defaultNamespace === '' ? null : defaultNamespace;
  }

  if (prefix === 'xml') return XML_NAMESPACE;

  const namespace = bindings.get(prefix);
  if (namespace === undefined || namespace === '') {
    throw new Error('GPX XML 格式无效：未绑定的命名空间前缀');
  }
  return namespace;
}

function isGpxNamespace(namespaceUri: string | null): boolean {
  return namespaceUri === GPX_NAMESPACE_1_0 || namespaceUri === GPX_NAMESPACE_1_1;
}

function toRawElement(node: unknown): RawElement | null {
  if (typeof node !== 'object' || node === null || Array.isArray(node)) return null;

  const record = node as OrderedNode;
  for (const [tagName, value] of Object.entries(record)) {
    if (tagName === ':@' || tagName.startsWith('#') || tagName.startsWith('?')) continue;
    if (tagName.startsWith('!') || !Array.isArray(value)) continue;

    const { prefix, localName } = splitQualifiedName(tagName);
    if (prefix === '' || localName.length === 0 || localName.includes(':')) {
      throw new Error('GPX XML 格式无效：元素名称不是合法的限定名');
    }

    return {
      tagName,
      prefix,
      localName,
      attributes: readRawAttributes(record[':@']),
      children: value,
    };
  }

  return null;
}

function readRawAttributes(rawAttributes: unknown): RawAttribute[] {
  const attributes: RawAttribute[] = [];
  if (typeof rawAttributes !== 'object' || rawAttributes === null || Array.isArray(rawAttributes)) {
    return attributes;
  }

  for (const [rawName, rawValue] of Object.entries(rawAttributes)) {
    if (typeof rawValue !== 'string') continue;
    const qualifiedName = rawName.startsWith('@_') ? rawName.slice(2) : rawName;
    const { prefix, localName } = splitQualifiedName(qualifiedName);
    attributes.push({ qualifiedName, prefix, localName, value: rawValue });
  }

  return attributes;
}

function splitQualifiedName(name: string): { prefix: string | null; localName: string } {
  const colon = name.indexOf(':');
  if (colon === -1) return { prefix: null, localName: name };
  return { prefix: name.slice(0, colon), localName: name.slice(colon + 1) };
}

function toTextPart(node: unknown): TextPart | null {
  if (typeof node !== 'object' || node === null || Array.isArray(node)) return null;

  const record = node as OrderedNode;
  const text = record['#text'];
  if (typeof text === 'string') return { kind: 'text', value: text };

  const cdata = record[CDATA_PROPERTY_NAME];
  if (Array.isArray(cdata)) {
    let value = '';
    for (const item of cdata) {
      if (typeof item !== 'object' || item === null || Array.isArray(item)) continue;
      const itemText = (item as OrderedNode)['#text'];
      if (typeof itemText === 'string') value += itemText;
    }
    return { kind: 'cdata', value };
  }

  return null;
}

function childrenNamed(element: ParsedElement, localName: string): ParsedElement[] {
  return element.children.filter((child) => child.isGpx && child.localName === localName);
}

function hasChildNamed(element: ParsedElement, localName: string): boolean {
  return element.children.some((child) => child.isGpx && child.localName === localName);
}

function findChildNamed(element: ParsedElement, localName: string): ParsedElement | null {
  for (const child of element.children) {
    if (child.isGpx && child.localName === localName) return child;
  }
  return null;
}

function readChildText(element: ParsedElement, localName: string): string | null {
  const child = findChildNamed(element, localName);
  return child === null ? null : readElementText(child);
}

function readElementText(element: ParsedElement): string | null {
  if (element.textParts.length === 0) return null;

  let text = '';
  for (const part of element.textParts) {
    text += part.kind === 'text' ? decodeXmlEntities(part.value) : part.value;
  }
  return text;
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

function hasPositiveGeometry(segment: TrackSegment): boolean {
  for (let index = 1; index < segment.length; index += 1) {
    if (!positionsEquivalent(segment[index - 1]!, segment[index]!)) return true;
  }
  return false;
}

/**
 * Compares geographic positions without a distance epsilon. Equivalent
 * positions include +/-180 longitude spellings and every longitude at a pole.
 */
function positionsEquivalent(first: TrackPoint, second: TrackPoint): boolean {
  if (first.latitude !== second.latitude) return false;
  if (first.longitude === second.longitude) return true;
  if (Math.abs(first.latitude) === 90) return true;
  return Math.abs(first.longitude - second.longitude) === 360;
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
