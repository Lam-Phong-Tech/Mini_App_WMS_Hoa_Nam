/** UI copy only. Values, queries and search callbacks never pass through here. */
const SHORT_SEARCH_HINTS:Readonly<Record<string,string>>=Object.freeze({
 'Tìm theo mã phiếu, serial, người thao tác':'Phiếu, serial, người',
 'Tìm phiên, chứng từ hoặc người thao tác':'Phiên, phiếu, người',
 'Mã phiếu, tên phiếu hoặc kho':'Mã/tên phiếu, kho',
 'Tìm mã chứng từ, loại, đối tác…':'Mã, loại, đối tác',
 'Tìm mã, tên trong phần đã tải…':'Mã/tên đã tải',
 'Tìm hồ sơ, serial, khách hàng, lỗi...':'Hồ sơ, serial, khách, lỗi',
 'Tìm mã hồ sơ hoặc serial':'Mã hồ sơ, serial',
 'Tìm mã phiên hoặc mã phiếu':'Mã phiên, mã phiếu',
 'Tìm UID hoặc serial':'UID, serial',
 'Tìm UID, sản phẩm, serial…':'UID, tên, serial',
 'Mã sản phẩm, tên, SKU, serial…':'Mã, tên, SKU, serial',
 'Nhập mã, tên sản phẩm, SKU, serial...':'Mã, tên, SKU, serial',
 'Nhập mã, tên sản phẩm, SKU, Serial...':'Mã, tên, SKU, serial',
 'Nhập serial chính xác...':'Serial chính xác',
 'Nhập mã hiện vật chính xác...':'Mã hiện vật chính xác',
 'Tìm tên hoặc mã NCC…':'Tên hoặc mã NCC',
 'Tìm lỗi: nguồn, giấy, kết nối...':'Tên lỗi tiếp nhận',
 'Nhập mã hoặc tên lỗi':'Mã hoặc tên lỗi',
});
export interface SearchHintCandidate{text:string;fontSize:number}
export function searchHintCandidates(placeholder:unknown,fontSize:number):readonly SearchHintCandidate[]|undefined{
 if(typeof placeholder!=='string'||!SHORT_SEARCH_HINTS[placeholder])return;
 // Some legacy screen scales reduce inputs below a readable search size.
 // This floor belongs only to these search fields, never the global theme.
 const preferred=Math.max(14,fontSize),short=SHORT_SEARCH_HINTS[placeholder],minimum=14;
 const raw=[{text:placeholder,fontSize:preferred},{text:short,fontSize:preferred},{text:short,fontSize:Math.max(minimum,preferred-1)},{text:short,fontSize:minimum}];
 return raw.filter((c,i)=>raw.findIndex(x=>x.text===c.text&&x.fontSize===c.fontSize)===i);
}
export function firstFittingSearchHint(candidates:readonly SearchHintCandidate[],fits:Readonly<Record<number,boolean>>):number{
 const found=candidates.findIndex((_,i)=>fits[i]===true);return found>=0?found:candidates.length-1;
}
