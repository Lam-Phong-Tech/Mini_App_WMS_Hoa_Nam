import React, {useRef, useState} from 'react';
import {captureSessionScope, isSessionScopeCurrent} from '../../auth/session';
import {p08ContextKey, type P08Batch, type P08Context} from '../../services/wms/p08History';
import {Dialog} from '../../ui/Dialog';
import {Button} from '../../ui/Button';
import {P23SessionDetail} from './P23Presentation';
import {p23RelatedNavigation} from './p23RelatedNavigation';
import type {P08HistoryScreenProps} from './P08HistoryScreen';

/** Same verified owner response, classic P08.S03 presentation. No second session GET. */
export function P08VerifiedSession({data, context, disabled, warehouseName, onOpenDocument, onOpenWarranty}: {
  data: NonNullable<P08Batch['sessionProjection']>; context: P08Context; disabled: boolean; warehouseName?: string;
  onOpenDocument: P08HistoryScreenProps['onOpenDocument']; onOpenWarranty?: P08HistoryScreenProps['onOpenWarranty'];
}) {
  const binding = p08ContextKey(context), captured = captureSessionScope();
  const current = useRef({data, binding, disabled}); current.current = {data, binding, disabled};
  const [reader, setReader] = useState<{data: typeof data; binding: string; text: string}>();
  const active = () => !current.current.disabled && current.current.data === data && current.current.binding === binding && isSessionScopeCurrent(captured);
  const visible = !!reader && reader.data === data && reader.binding === binding && active();
  return <>
    <P23SessionDetail data={data} warehouseName={warehouseName}
      onRead={text => {if (active() && data.events.some(event => event.displayCode === text)) setReader({data, binding, text});}}
      onOpenRelated={disabled ? undefined : link => {
        if (!active()) return;
        const target = p23RelatedNavigation(link, data.evidence.relatedDocuments,
          context.session?.activeWarehouseId ?? '', context.user?.permissions ?? []);
        if (target?.owner !== 'document') return;
        if (target.target.kind === 'warranty') onOpenWarranty?.(target.target.id);
        else onOpenDocument(target.target.kind, target.target.id);
      }}/>
    <Dialog visible={visible} title="Mã đã ghi nhận" message={visible ? reader!.text : undefined}
      onDismiss={() => setReader(undefined)} footer={<Button label="Đóng" variant="secondary" onPress={() => setReader(undefined)}/>}/>
  </>;
}
