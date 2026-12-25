import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Pressable, ScrollView, View} from 'react-native';
import {HN_UI} from '../../theme/uiKitV3';
import {SCANNER_REFERENCE_COLORS} from '../../theme/reference/scannerReference';
import {ScannerTextInput} from '../../ui/ScannerTextInput';
import {P04Text as Text} from './P04Text';
import {P04Icon} from './P04Icon';
import {p04} from './P04Frame';
import {fetchP04Suppliers, supplierErrorMessage, type P04Supplier} from './p04Directory';
import {P04DropdownOption, P04SelectOverlay, p04DropdownStyles, useP04SelectOverlay, type P04SelectViewport} from './P04SelectOverlay';

function normalized(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLocaleLowerCase('vi').trim();
}
function display(supplier: Pick<P04Supplier, 'name' | 'code' | 'display_name'>) {
  return supplier.display_name ?? (supplier.code ? `${supplier.code} - ${supplier.name}` : supplier.name);
}

/** Fetch a complete, bounded directory before advertising a total or searching it. */
async function readCatalog(loader: typeof fetchP04Suppliers, warehouse: string, signal: AbortSignal) {
  const items: P04Supplier[] = [], ids = new Set<string>();
  let total: number | undefined;
  for (let page = 1; ; page++) {
    if (signal.aborted) return undefined;
    const result = await loader(warehouse, '', page, signal);
    if (signal.aborted) return undefined;
    total ??= result.total;
    if (!Number.isSafeInteger(total) || total < 0 || total > 2000 || result.total !== total ||
      result.items.length !== Math.min(20, total - items.length))
      throw new Error('Chưa tải đủ danh mục nhà cung cấp. Vui lòng tải lại.');
    for (const item of result.items) {
      const id = item.id.toLowerCase();
      if (ids.has(id)) throw new Error('Danh mục nhà cung cấp đã thay đổi. Vui lòng tải lại.');
      ids.add(id); items.push(item);
    }
    if (items.length === total) return items;
  }
}

export function P04SupplierSelect({warehouseId, value, name, code, disabled = false, onChange, loader = fetchP04Suppliers, viewport}: {
  warehouseId?: string; value?: string; name?: string; code?: string; disabled?: boolean;
  onChange: (supplier: P04Supplier | undefined) => void; loader?: typeof fetchP04Suppliers; viewport?: P04SelectViewport;
}) {
  const select = useP04SelectOverlay({disabled: disabled || !warehouseId, scopeKey: warehouseId, viewport, desiredHeight: 306});
  const { open: selectOpen, current: selectCurrent } = select;
  const [items, setItems] = useState<P04Supplier[]>([]), [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false), [error, setError] = useState<string>(), [retry, setRetry] = useState(0);
  const [scroll, setScroll] = useState({offset: 0, visible: 0, content: 0});
  const list = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const latestChange = useRef(onChange), queryRevision = useRef(0);
  latestChange.current = onChange;
  useEffect(() => {
    queryRevision.current++;
    setItems([]); setError(undefined); setQuery(''); setScroll({offset: 0, visible: 0, content: 0});
    if (!selectOpen || !warehouseId || disabled) {setLoading(false); return;}
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    readCatalog(loader, warehouseId, controller.signal).then(result => {
      if (active && selectCurrent() && result) setItems(result);
    }).catch(reason => {
      if (active && selectCurrent()) setError(supplierErrorMessage(reason));
    }).finally(() => {if (active) setLoading(false);});
    return () => {active = false; controller.abort();};
  }, [selectOpen, selectCurrent, warehouseId, disabled, loader, retry]);
  const visible = useMemo(() => {
    const q = normalized(query);
    return items.filter(item => normalized(item.name).includes(q) || normalized(item.code ?? '').includes(q));
  }, [items, query]);
  const latestOptions = useRef({visible, loading, error});
  latestOptions.current = {visible, loading, error};
  const actionRevision = queryRevision.current;
  const acceptsAction = () => select.acceptsAction() && actionRevision === queryRevision.current &&
    latestChange.current === onChange && !latestOptions.current.loading && !latestOptions.current.error;
  const panelHeight = select.placement?.maxHeight ?? 0;
  const thumbHeight = scroll.content > 0 ? Math.min(scroll.visible, Math.max(20, scroll.visible * scroll.visible / scroll.content)) : 0;
  const thumbTop = Math.max(0, Math.min(1, scroll.offset / Math.max(1, scroll.content - scroll.visible))) * (scroll.visible - thumbHeight);
  const chosenDisplay = name
    ? code?.trim() ? `${name}\n${code.trim()}` : name
    : 'Chưa chọn';
  return <>
    <View ref={select.trigger} testID="P04.supplier.anchor" collapsable={false}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Nhà cung cấp: ${chosenDisplay}`}
        accessibilityState={{expanded: select.open, disabled: disabled || !warehouseId}}
        disabled={disabled || !warehouseId} onPress={select.show}
        style={[p04.control, { paddingVertical: 6 }, select.open && {borderColor: SCANNER_REFERENCE_COLORS.dropdown.expandedBorder, backgroundColor: SCANNER_REFERENCE_COLORS.dropdown.expandedSurface}, (disabled || !warehouseId) && {backgroundColor: HN_UI.disabled, borderColor: HN_UI.border}]}>
        <P04Icon name="warehouse" color={HN_UI.textLink} size={23}/>
        <Text style={p04.value} numberOfLines={2}>{name ? chosenDisplay : 'Chọn nhà cung cấp'}</Text>
        <View style={{transform: [{rotate: select.open ? '-90deg' : '90deg'}]}}><P04Icon name="chevron-right" color={HN_UI.textSecondary} size={18}/></View>
      </Pressable>
    </View>
    <P04SelectOverlay select={select} label="Chọn nhà cung cấp" dismissLabel="Đóng lựa chọn nhà cung cấp">
      <View testID="P04.supplier.popup" style={[p04DropdownStyles.popup, select.placement, {height: panelHeight}]}>
        <ScannerTextInput accessibilityLabel="Tìm nhà cung cấp" placeholder="Tìm tên hoặc mã NCC…" maxLength={200}
          placeholderTextColor={SCANNER_REFERENCE_COLORS.dropdown.code}
          value={query} editable={!loading && !error} autoCorrect={false} autoCapitalize="none" returnKeyType="search"
          onChangeText={q => {queryRevision.current++; setQuery(q); setScroll(current => ({...current, offset: 0})); list.current?.scrollTo({y: 0, animated: false});}}
          style={{height: 48, minHeight: 48, borderWidth: 1, borderColor: HN_UI.inputBorder, borderRadius: 8, paddingHorizontal: 12, color: SCANNER_REFERENCE_COLORS.dropdown.ink, fontSize: 15, backgroundColor: HN_UI.input}}/>
        <Text style={{fontSize: 11, lineHeight: 18, color: HN_UI.textSecondary, marginHorizontal: 6, marginTop: 6}}>Tìm theo tên có dấu, không dấu hoặc mã NCC</Text>
        {loading ? <Text accessibilityLiveRegion="polite" style={p04.small}>Đang tải nhà cung cấp…</Text> : error ?
          <View style={{flex: 1, minHeight: 0, padding: 6}}><Text accessibilityLiveRegion="polite" style={{...p04.small, color: HN_UI.danger}}>{error}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Tải lại nhà cung cấp" onPress={() => setRetry(current => current + 1)} style={{paddingVertical: 10}}><Text style={{color: HN_UI.textLink}}>Tải lại nhà cung cấp</Text></Pressable></View> : <>
          <View style={{flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: SCANNER_REFERENCE_COLORS.dropdown.rule, marginHorizontal: 5, minHeight: 26}}>
            <Text accessibilityLiveRegion="polite" style={{fontSize: 11, lineHeight: 18, color: SCANNER_REFERENCE_COLORS.dropdown.count, flex: 1}}>{`${query.trim() ? `${visible.length}/` : ''}${items.length} nhà cung cấp`}</Text>
            {value && <Pressable accessibilityRole="button" accessibilityLabel="Xóa nhà cung cấp đã chọn" onPress={() => {if (!acceptsAction()) return; select.close(); latestChange.current(undefined);}}><Text style={{fontSize: 11, color: HN_UI.textLink}}>Bỏ chọn</Text></Pressable>}
          </View>
          <View style={{flex: 1, minHeight: 0, position: 'relative'}}>
            <ScrollView ref={list} testID="P04.supplier.list" style={{flex: 1, minHeight: 0}} contentContainerStyle={{paddingRight: 5}}
              keyboardShouldPersistTaps="handled" nestedScrollEnabled bounces={false} overScrollMode="never" scrollEventThrottle={16}
              showsVerticalScrollIndicator={false}
              onLayout={event => {const height = event.nativeEvent.layout.height; setScroll(current => ({...current, visible: height}));}}
              onContentSizeChange={(_width, height) => setScroll(current => ({...current, content: height}))}
              onScroll={event => {const {contentOffset, contentSize, layoutMeasurement} = event.nativeEvent; setScroll({offset: contentOffset.y, content: contentSize.height, visible: layoutMeasurement.height});}}>
              {!visible.length && <Text style={{...p04.small, padding: 10}}>Không có nhà cung cấp phù hợp.</Text>}
              {visible.map(item => <P04DropdownOption key={item.id} label={`Chọn ${display(item)}`} name={item.name}
                detail={item.code || 'Chưa được cấp mã'} selected={item.id === value} onPress={() => {
                  if (!acceptsAction() || !latestOptions.current.visible.includes(item)) return;
                  select.close(); latestChange.current(item);
                }}/>) }
            </ScrollView>
            {scroll.content > scroll.visible && scroll.visible > 0 && <View pointerEvents="none" style={{position: 'absolute', top: 0, right: 0, bottom: 0, width: 3, borderRadius: 2, backgroundColor: HN_UI.canvas}}>
              <View testID="P04.supplier.scroll-thumb" style={{position: 'absolute', top: thumbTop, height: thumbHeight, width: 3, borderRadius: 2, backgroundColor: HN_UI.borderSelected}}/>
            </View>}
          </View>
        </>}
      </View>
    </P04SelectOverlay>
  </>;
}
