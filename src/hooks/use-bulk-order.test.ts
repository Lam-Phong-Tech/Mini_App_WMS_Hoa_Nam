import { beforeEach, describe, expect, it, vi } from "vitest";

const { cart, navigate, openSnackbar, setSelectedItems, rememberSelectedProducts } = vi.hoisted(() => ({ cart: vi.fn(), openSnackbar: vi.fn(), navigate: vi.fn(), setSelectedItems: vi.fn(), rememberSelectedProducts: vi.fn() }));
vi.mock("@/state/order-context", () => ({ useOrderCart: cart }));
vi.mock("@/hooks/use-app-snackbar", () => ({ useAppSnackbar: () => ({ openSnackbar }) }));
vi.mock("@/motion/nav", () => ({ useNavigate: () => navigate }));
vi.mock("@/state/quote-workflow-context", () => ({ useQuoteWorkflow: () => ({ setSelectedItems, rememberSelectedProducts }) }));

import { useBulkOrder } from "@/hooks/use-bulk-order";
import type { ProductCardDto } from "@/types/public-api";

const product = (id: string, availability: string) => ({
  product_id: id, slug: id.toLowerCase(), name: `Máy ${id}`, model: id, primary_code: id, availability, price: 1_000_000, unit: "chiếc",
  category: { code: "PT_DRILL", name: "Máy khoan" }, variants: [],
}) as unknown as ProductCardDto;
const drill = product("A1", "IN_STOCK");
const saw = product("B2", "IN_STOCK");
const soldOut = product("C3", "PREORDER");

describe("mua cả danh sách", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("chưa bật đặt hàng thì không có nút mua", () => {
    cart.mockReturnValue(null);
    expect(useBulkOrder([drill])).toBeNull();
  });

  it("chỉ thêm máy đang bán và chưa có trong giỏ, bấm nhiều lần không cộng dồn", () => {
    const add = vi.fn();
    cart.mockReturnValue({ lines: [{ product: drill }], add });
    const action = useBulkOrder([drill, saw, soldOut]);
    expect(action?.label).toBe("Thêm B2 vào giỏ");
    action?.run();
    expect(add.mock.calls).toEqual([[saw]]);
    expect(navigate).toHaveBeenCalledWith("/cart", { animate: false });
  });

  it("nói rõ là phần còn lại khi đã có món trong giỏ", () => {
    const nail = product("D4", "IN_STOCK");
    cart.mockReturnValue({ lines: [{ product: drill }], add: vi.fn() });
    expect(useBulkOrder([drill, saw, nail])?.label).toBe("Thêm 2 món còn lại vào giỏ");
    cart.mockReturnValue({ lines: [], add: vi.fn() });
    expect(useBulkOrder([drill, saw, soldOut])?.label).toBe("Thêm 2 sản phẩm vào giỏ");
  });

  it("giỏ không đủ chỗ thì nói còn bao nhiêu món chưa vào", () => {
    const many = Array.from({ length: 49 }, (_, index) => ({ product: product(`Z${index}`, "IN_STOCK") }));
    cart.mockReturnValue({ lines: many.slice(1), add: vi.fn() });
    useBulkOrder([drill, saw])?.run();
    expect(openSnackbar).not.toHaveBeenCalled();
    cart.mockReturnValue({ lines: many, add: vi.fn() });
    useBulkOrder([drill, saw])?.run();
    expect(openSnackbar).toHaveBeenCalledWith(expect.objectContaining({ text: "Giỏ đã đủ 50 sản phẩm khác nhau nên 1 sản phẩm chưa vào giỏ" }));
  });

  it("mọi máy đã có trong giỏ thì nút dẫn tới giỏ", () => {
    cart.mockReturnValue({ lines: [{ product: drill }, { product: saw }], add: vi.fn() });
    expect(useBulkOrder([drill, saw])?.label).toBe("Xem giỏ hàng");
  });

  it("toàn hàng chưa có sẵn thì chuyển sang đặt trước, kèm đúng các máy đó", () => {
    cart.mockReturnValue({ lines: [], add: vi.fn() });
    const action = useBulkOrder([soldOut]);
    expect(action?.label).toBe("Đặt trước C3");
    action?.run();
    expect(setSelectedItems).toHaveBeenCalledWith([{ product_id: "C3", variant_id: null, quantity: null }]);
    expect(navigate).toHaveBeenCalledWith("/quote", { animate: false });
  });
});
