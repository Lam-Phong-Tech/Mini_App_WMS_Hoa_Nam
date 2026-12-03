import React from 'react';
import { Platform, Pressable, View, type TextStyle } from 'react-native';
import { ScannerNativeText as Text } from '../../../ui/ScannerNativeText';
import { HN_OPERATIONS } from '../../../ui/hnHomeTokens';
import { P04Icon } from '../../inbound/P04Icon';
import type { Document } from './contract';
import {
  documentPartnerLabel,
  documentReferenceLabel,
  documentStatusPresentation,
} from './presentation';
import { p12Layout } from './styles';
import { RecordTimeBadge } from '../../../ui/RecordTimeBadge';

/** Fit normal PN/PX numbers alongside the date; unusually long IDs may wrap. */
export function documentNumberFontSize(value: string, scale: number): number {
  return Math.max(12, Math.min(21, 180 / (Math.max(value.length, 1) * 0.68))) * scale;
}

// Only an unqualified PREFIX-YYYYMMDDHHMMSS number can be split losslessly.
// A separated sequence, custom number or qualifier remains part of its label.
const TIMESTAMP_DOCUMENT_NUMBER =
  /^([A-Za-z0-9]+-(?:19|20)\d{6})((?:[01]\d|2[0-3])[0-5]\d[0-5]\d)$/;

/** Compact only the timestamp encoded in the complete authoritative number. */
export function formatDocumentDateCode(rawNumber: string): string {
  const clean = (rawNumber || '').trim();
  return clean.match(TIMESTAMP_DOCUMENT_NUMBER)?.[1] ?? clean;
}

/** Metadata time is accepted for compatibility, but never supplies identity. */
export function extractDocumentTimeSuffix(
  docNumber: string,
  _rawTime?: unknown,
): string {
  const clean = (docNumber || '').trim();
  const match = clean.match(TIMESTAMP_DOCUMENT_NUMBER);
  return match ? `#${match[2]}` : '';
}

/** List-only presenter. The owner retains the exact GET, scope and navigation. */
export function P12DocumentRow({
  doc,
  number,
  date,
  scale,
  showPartner,
  onOpen,
  onReadNumber,
  layout,
}: {
  doc: Document;
  number: string;
  date: string;
  scale: number;
  showPartner: boolean;
  onOpen(): void;
  onReadNumber(): void;
  layout?: ReturnType<typeof p12Layout>;
}) {
  const s = React.useMemo(() => layout ?? p12Layout(scale), [layout, scale]),
    tone = HN_OPERATIONS[doc.type],
    status = documentStatusPresentation(doc),
    reference = documentReferenceLabel(doc);
  const partner = doc.source.partner as { display_name?: unknown } | undefined;
  const timeSuffix = extractDocumentTimeSuffix(number);
  const displayNumber = formatDocumentDateCode(number);
  return (
    <Pressable
      testID="P12.document-row"
      accessibilityRole="button"
      accessibilityLabel={'Mở chứng từ ' + number}
      accessibilityHint="Mở chi tiết; nhấn giữ để đọc đầy đủ mã chứng từ"
      style={[s.card, s.record]}
      onPress={onOpen}
      onLongPress={onReadNumber}
    >
      <View
        testID="P12.row.icon"
        style={[s.tile, { backgroundColor: tone.soft, flexShrink: 0 }]}
      >
        <P04Icon
          name={
            doc.type === 'inbound'
              ? 'down'
              : doc.type === 'outbound'
              ? 'up'
              : 'tool'
          }
          color={tone.ink}
          size={28 * scale}
        />
      </View>
      <View style={[s.fill, s.recordCopy]}>
        <Text
          numberOfLines={2}
          ellipsizeMode="tail"
          style={[
            s.recordTitle,
            {fontSize: documentNumberFontSize(displayNumber, scale), lineHeight: documentNumberFontSize(displayNumber, scale) * 1.3},
            Platform.OS === 'web' ? ({overflowWrap: 'anywhere'} as TextStyle) : undefined,
          ]}
        >
          {displayNumber}
        </Text>
        {timeSuffix ? (
          <RecordTimeBadge suffix={timeSuffix} scale={scale} />
        ) : null}
        {reference ? (
          <Text numberOfLines={1} ellipsizeMode="tail" style={s.recordReference}>
            {reference}
          </Text>
        ) : null}
        <Text numberOfLines={1} style={s.recordSubtitle}>
          {
            { inbound: 'Nhập kho', outbound: 'Xuất kho', warranty: 'Bảo hành' }[
              doc.type
            ]
          }
        </Text>
        {showPartner && (
          <Text numberOfLines={1} ellipsizeMode="tail" style={s.recordSubtitle}>
            {documentPartnerLabel(doc)}
          </Text>
        )}
      </View>
      <View style={s.recordMeta}>
        <Text numberOfLines={1} style={s.recordDate}>
          {date}
        </Text>
        <View
          style={[
            s.badge,
            s.recordBadge,
            { backgroundColor: status.background },
          ]}
        >
          <Text
            numberOfLines={2}
            style={[s.badgeText, s.recordBadgeText, { color: status.color }]}
          >
            {status.label}
          </Text>
        </View>
      </View>
      <P04Icon name="chevron" size={16 * scale} />
    </Pressable>
  );
}
