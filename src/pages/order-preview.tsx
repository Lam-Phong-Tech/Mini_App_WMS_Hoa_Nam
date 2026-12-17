import { FormEvent, useRef, useState } from "react";
import { useNavigate, useParams } from "zmp-ui";

import { getProductDisplayName } from "@/catalogue/catalogue-utils";
import { AppShell } from "@/components/app-shell";
import { PublicImage } from "@/components/catalogue/public-image";
import { OrderQuantity } from "@/components/order-preview-controls";
import { UiIcon } from "@/components/ui-icon";
import { formatOrderMoney, getOrderTotals, PreviewOrderLine, PreviewShipping, validatePreviewShipping } from "@/order-preview/order-model";
import { FoundationRoute } from "@/routes";
import { useOrderPreview } from "@/state/order-preview-context";

const route: FoundationRoute = { key: "order-preview", path: "/cart", title: "Đặt hàng mô phỏng", eyebrow: "BẢN DEV" };
const modelLabel = (line: PreviewOrderLine) => line.product.primary_code ?? line.product.model ?? line.product.name;

const OrderSteps = ({ step }: { step: number }) => <ol className="order-steps" aria-label="Các bước đặt hàng">{["Giỏ hàng", "Nhận hàng", "Xác nhận"].map((label, index) => <li key={label} className={index + 1 <= step ? "is-current" : ""} aria-current={index + 1 === step ? "step" : undefined}><span>{index + 1 < step ? <UiIcon name="check" size={16} /> : index + 1}</span>{label}</li>)}</ol>;

const OrderUnavailable = () => {
  const navigate = useNavigate();
  return <AppShell route={route}><section className="order-screen" aria-labelledby="order-unavailable-title">
    <button type="button" className="order-back" onClick={() => navigate("/home", { animate: false })}><UiIcon name="arrowLeft" size={19} />Trang chủ</button>
    <section className="order-empty order-empty--unavailable">
      <span><UiIcon name="shoppingCart" size={34} /></span>
      <h1 id="order-unavailable-title">Chế độ đặt hàng chưa được bật</h1>
      <p>Bạn vẫn có thể gửi yêu cầu tư vấn để Hoa Nam liên hệ báo giá và hỗ trợ đặt hàng.</p>
      <button type="button" className="order-button" onClick={() => navigate("/quote?source=contact", { animate: false })}>Gửi yêu cầu tư vấn <UiIcon name="arrowRight" size={20} /></button>
      <button type="button" className="order-empty__link" onClick={() => navigate("/products", { animate: false })}>Xem sản phẩm</button>
    </section>
  </section></AppShell>;
};

const OrderEmpty = () => {
  const navigate = useNavigate();
  return <section className="order-empty"><span><UiIcon name="shoppingCart" size={34} /></span><h2>Giỏ hàng đang trống</h2><p>Chọn sản phẩm để thử giá, số lượng và các bước đặt hàng.</p><button type="button" className="order-button" onClick={() => navigate("/products", { animate: false })}>Khám phá sản phẩm <UiIcon name="arrowRight" size={20} /></button></section>;
};

const OrderTotals = ({ lines, delivery, cartOnly = false }: { lines: PreviewOrderLine[]; delivery: PreviewShipping["delivery"]; cartOnly?: boolean }) => {
  const totals = getOrderTotals(lines, delivery);
  return <dl className="order-totals"><div><dt>Tiền sản phẩm</dt><dd>{formatOrderMoney(totals.subtotal)}</dd></div><div><dt>Phí giao hàng minh họa</dt><dd>{cartOnly ? "Chọn ở bước tiếp theo" : formatOrderMoney(totals.deliveryFee)}</dd></div><div className="order-totals__total"><dt>{cartOnly ? "Tạm tính" : "Tổng tiền mô phỏng"}</dt><dd>{formatOrderMoney(cartOnly ? totals.subtotal : totals.total)}</dd></div><p>Giá, phí và tổng tiền chỉ để thử giao diện; chưa áp dụng thuế/phí thực tế.</p></dl>;
};

export const OrderCartPage = () => {
  const navigate = useNavigate();
  const cart = useOrderPreview();
  if (!cart) return <OrderUnavailable />;
  return <AppShell route={route}>
    <section className="order-screen" aria-labelledby="order-cart-title">
      <button type="button" className="order-back" onClick={() => navigate("/products", { animate: false })}><UiIcon name="arrowLeft" size={19} />Tiếp tục chọn sản phẩm</button>
      <header className="order-heading"><span>ĐẶT HÀNG · BẢN DEV</span><h1 id="order-cart-title">Giỏ hàng của bạn</h1><p>Chọn số lượng rồi điền thông tin nhận hàng.</p></header>
      <OrderSteps step={1} />
      {!cart.lines.length ? <OrderEmpty /> : <div className="order-layout">
        <section className="order-card" aria-label="Sản phẩm trong giỏ"><div className="order-section-heading"><h2>Sản phẩm đã chọn</h2><span>{cart.count} sản phẩm</span></div>
          <ul className="order-lines">{cart.lines.map((line) => <li key={line.key}>
            <PublicImage media={line.product.cover_media} alt={line.product.name} className="order-lines__image" />
            <div className="order-lines__copy"><small>{modelLabel(line)}{line.variantName ? ` · ${line.variantName}` : ""}</small><h3>{getProductDisplayName(line.product)}</h3><strong>{formatOrderMoney(line.unitPrice)} <em>/ sản phẩm</em></strong><span className="order-demo-label">Giá minh họa · DEV</span>{line.product.availability === "PREORDER" ? <small>Đặt trước · thời gian cung ứng chưa xác nhận</small> : null}<OrderQuantity quantity={line.quantity} label={modelLabel(line)} onChange={(quantity) => cart.updateQuantity(line.key, quantity)} /></div>
            <div className="order-lines__end"><button type="button" aria-label={`Xóa ${modelLabel(line)} khỏi giỏ`} onClick={() => cart.remove(line.key)}><UiIcon name="trash" size={19} /></button><strong>{formatOrderMoney(line.unitPrice * line.quantity)}</strong></div>
          </li>)}</ul>
        </section>
        <aside className="order-card order-summary"><h2>Tóm tắt giỏ hàng</h2><OrderTotals lines={cart.lines} delivery={cart.shipping.delivery} cartOnly /><button type="button" className="order-button" onClick={() => navigate("/checkout", { animate: false })}>Tiếp tục nhận hàng <UiIcon name="arrowRight" size={20} /></button><p className="order-session-note"><UiIcon name="info" size={16} />Giỏ hàng và thông tin nhận hàng chỉ giữ trong phiên này.</p></aside>
      </div>}
    </section>
  </AppShell>;
};

export const OrderCheckoutPage = () => {
  const cart = useOrderPreview();
  const navigate = useNavigate();
  const [step, setStep] = useState<2 | 3>(2);
  const [errors, setErrors] = useState<Partial<Record<keyof PreviewShipping, string>>>({});
  const [acknowledged, setAcknowledged] = useState(false);
  const [confirmError, setConfirmError] = useState("");
  const confirmLock = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  if (!cart) return <OrderUnavailable />;
  const shipping = cart.shipping;
  const update = (field: keyof PreviewShipping, value: string) => {
    cart.setShipping({ ...shipping, [field]: value });
    setErrors((current) => ({ ...current, [field]: undefined }));
    setConfirmError("");
  };
  const review = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors = validatePreviewShipping(shipping);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLInputElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    setStep(3); setAcknowledged(false);
    requestAnimationFrame(() => headingRef.current?.focus());
  };
  const confirmOrder = () => {
    if (confirmLock.current || !acknowledged) return;
    confirmLock.current = true;
    const order = cart.confirm();
    if (order) navigate(`/orders-preview/${encodeURIComponent(order.id)}`, { animate: false, replace: true });
    else { confirmLock.current = false; setConfirmError("Thông tin chưa hợp lệ. Vui lòng kiểm tra lại giỏ hàng và địa chỉ."); }
  };
  return <AppShell route={route}>
    <section className="order-screen" aria-labelledby="order-checkout-title">
      <button type="button" className="order-back" onClick={() => step === 3 ? setStep(2) : navigate("/cart", { animate: false })}><UiIcon name="arrowLeft" size={19} />{step === 3 ? "Sửa thông tin nhận hàng" : "Quay lại giỏ hàng"}</button>
      <header className="order-heading"><span>ĐẶT HÀNG · BẢN DEV</span><h1 id="order-checkout-title" ref={headingRef} tabIndex={-1}>{step === 2 ? "Thông tin nhận hàng" : "Kiểm tra đơn hàng"}</h1><p>{step === 2 ? "Nhập thông tin để thử luồng nhận hàng. Không gửi dữ liệu lên máy chủ." : "Rà soát sản phẩm, địa chỉ và tổng tiền trước khi xác nhận mô phỏng."}</p></header>
      <OrderSteps step={step} />
      {!cart.lines.length ? <OrderEmpty /> : <div className="order-layout">
        {step === 2 ? <form ref={formRef} className="order-card order-shipping-form" onSubmit={review} noValidate aria-label="Thông tin người nhận">
          <h2>Người nhận</h2>
          <label htmlFor="order-name">Họ và tên <span aria-hidden="true">*</span></label><input id="order-name" name="fullName" autoComplete="off" placeholder="Nhập họ và tên người nhận" maxLength={100} value={shipping.fullName} required aria-invalid={Boolean(errors.fullName)} aria-describedby={errors.fullName ? "order-name-error" : undefined} onChange={(event) => update("fullName", event.target.value)} />{errors.fullName ? <p id="order-name-error" className="order-field-error" role="alert">{errors.fullName}</p> : null}
          <label htmlFor="order-phone">Số điện thoại <span aria-hidden="true">*</span></label><input id="order-phone" name="phone" type="tel" autoComplete="off" inputMode="tel" placeholder="Nhập số điện thoại liên hệ" maxLength={30} value={shipping.phone} required aria-invalid={Boolean(errors.phone)} aria-describedby={errors.phone ? "order-phone-error" : undefined} onChange={(event) => update("phone", event.target.value)} />{errors.phone ? <p id="order-phone-error" className="order-field-error" role="alert">{errors.phone}</p> : null}
          <fieldset className="order-delivery"><legend>Cách nhận hàng</legend><label><input type="radio" name="delivery" value="delivery" checked={shipping.delivery === "delivery"} onChange={() => update("delivery", "delivery")} /><span><b>Giao đến địa chỉ</b><small>Phí minh họa 30.000 đ</small></span></label><label><input type="radio" name="delivery" value="pickup" checked={shipping.delivery === "pickup"} onChange={() => update("delivery", "pickup")} /><span><b>Nhận tại cửa hàng</b><small>Không phí giao · lựa chọn mô phỏng</small></span></label></fieldset>
          {shipping.delivery === "delivery" ? <><label htmlFor="order-address">Địa chỉ nhận hàng <span aria-hidden="true">*</span></label><textarea id="order-address" name="address" autoComplete="off" rows={3} placeholder="Số nhà, đường, phường/xã, tỉnh/thành phố" maxLength={500} value={shipping.address} required aria-invalid={Boolean(errors.address)} aria-describedby={errors.address ? "order-address-error" : undefined} onChange={(event) => update("address", event.target.value)} />{errors.address ? <p id="order-address-error" className="order-field-error" role="alert">{errors.address}</p> : null}</> : <p className="order-muted-note">Địa điểm và giờ nhận hàng thực tế chưa được cấu hình trong bản mô phỏng.</p>}
          <label htmlFor="order-note">Ghi chú <small>(không bắt buộc)</small></label><textarea id="order-note" name="note" rows={3} maxLength={1000} placeholder="Lưu ý cho đơn hàng" value={shipping.note} onChange={(event) => update("note", event.target.value)} />{errors.note ? <p className="order-field-error" role="alert">{errors.note}</p> : null}
          <section className="order-payment"><UiIcon name="info" size={20} /><div><strong>{shipping.delivery === "delivery" ? "Thanh toán khi nhận hàng" : "Thanh toán tại cửa hàng"}</strong><p>Chỉ mô phỏng phương thức. Không thu tiền, không kết nối cổng thanh toán.</p></div></section>
          <button className="order-button" type="submit">Kiểm tra đơn hàng <UiIcon name="arrowRight" size={20} /></button>
        </form> : <section className="order-review"><article className="order-card"><div className="order-section-heading"><h2>Thông tin nhận hàng</h2><button type="button" className="order-text-button" onClick={() => setStep(2)}>Chỉnh sửa</button></div><ShippingDetails shipping={shipping} /></article><article className="order-card"><div className="order-section-heading"><h2>Sản phẩm đã chọn</h2><button type="button" className="order-text-button" onClick={() => navigate("/cart", { animate: false })}>Sửa giỏ hàng</button></div><ReviewLines lines={cart.lines} /></article><div className="order-card"><h2>Thanh toán</h2><p>{shipping.delivery === "delivery" ? "Thanh toán khi nhận hàng" : "Thanh toán tại cửa hàng"} · Mô phỏng</p><p className="order-muted-note">Không phát sinh giao dịch tài chính khi bấm xác nhận.</p></div></section>}
        <aside className="order-card order-summary"><h2>Tóm tắt đơn hàng</h2><p>{cart.lines.length} dòng sản phẩm · {cart.count} sản phẩm</p><OrderTotals lines={cart.lines} delivery={shipping.delivery} />{step === 3 ? <><label className="order-acknowledge"><input type="checkbox" checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} /><span>Tôi hiểu đây là đơn mô phỏng, không phải đơn mua hàng thật.</span></label><button type="button" className="order-button" disabled={!acknowledged} onClick={confirmOrder}>Xác nhận đơn mô phỏng <UiIcon name="check" size={20} /></button>{confirmError ? <p role="alert" className="order-field-error">{confirmError}</p> : null}</> : <p className="order-session-note"><UiIcon name="info" size={16} />Bạn còn một bước kiểm tra trước khi xác nhận.</p>}</aside>
      </div>}
    </section>
  </AppShell>;
};

const ShippingDetails = ({ shipping }: { shipping: PreviewShipping }) => <dl className="order-shipping-details"><div><dt>Người nhận</dt><dd>{shipping.fullName}</dd></div><div><dt>Số điện thoại</dt><dd>{shipping.phone}</dd></div><div><dt>Nhận hàng</dt><dd>{shipping.delivery === "delivery" ? "Giao đến địa chỉ" : "Nhận tại cửa hàng (mô phỏng)"}</dd></div>{shipping.delivery === "delivery" ? <div><dt>Địa chỉ</dt><dd>{shipping.address}</dd></div> : null}{shipping.note ? <div><dt>Ghi chú</dt><dd>{shipping.note}</dd></div> : null}</dl>;

const ReviewLines = ({ lines }: { lines: PreviewOrderLine[] }) => <ul className="order-review-lines">{lines.map((line) => <li key={line.key}><PublicImage media={line.product.cover_media} alt={line.product.name} /><span><b>{modelLabel(line)}</b><span>{getProductDisplayName(line.product)}</span>{line.variantName ? <small>{line.variantName}</small> : null}<small>{formatOrderMoney(line.unitPrice)} × {line.quantity} · Giá minh họa</small></span><strong>{formatOrderMoney(line.unitPrice * line.quantity)}</strong></li>)}</ul>;

export const OrderPreviewResultPage = () => {
  const cart = useOrderPreview();
  const navigate = useNavigate();
  const { orderId } = useParams<{ orderId: string }>();
  if (!cart) return <OrderUnavailable />;
  const order = cart.orders.find((candidate) => candidate.id === orderId);
  return <AppShell route={route}><section className="order-screen" aria-labelledby="order-result-title">
    <header className="order-heading"><span>ĐẶT HÀNG · BẢN DEV</span><h1 id="order-result-title">{order ? "Đã tạo đơn mô phỏng" : "Đơn hàng mô phỏng"}</h1><p>Không gửi đơn đến Hoa Nam và không thu tiền. Dữ liệu sẽ mất khi tải lại hoặc đóng app.</p></header>
    {order ? <><section className="order-card order-result"><span className="order-result__icon"><UiIcon name="checkCircle" size={44} /></span><h2>Hoàn tất thử luồng đặt hàng</h2><p>Mã mô phỏng: <strong>{order.id}</strong></p><p>{new Date(order.createdAt).toLocaleString("vi-VN")}</p><p className="order-muted-note">Đây không phải xác nhận đơn thật hay cam kết cung ứng/giao hàng.</p></section><div className="order-layout"><div className="order-review"><section className="order-card"><h2>Thông tin nhận hàng</h2><ShippingDetails shipping={order.shipping} /></section><section className="order-card"><h2>Sản phẩm</h2><ReviewLines lines={order.lines} /></section></div><aside className="order-card order-summary"><h2>Chi tiết thanh toán mô phỏng</h2><OrderTotals lines={order.lines} delivery={order.shipping.delivery} /><p>{order.shipping.delivery === "delivery" ? "Thanh toán khi nhận hàng" : "Thanh toán tại cửa hàng"} · Chưa thu tiền</p><button className="order-button" type="button" onClick={() => navigate("/products", { animate: false })}>Tiếp tục chọn sản phẩm</button></aside></div></> : <section className="order-card">{orderId ? <p>Đơn mô phỏng không còn trong phiên này.</p> : null}{cart.orders.length ? <ul className="order-session-orders">{cart.orders.map((item) => <li key={item.id}><button type="button" onClick={() => navigate(`/orders-preview/${item.id}`, { animate: false })}><span><b>{item.id}</b><small>Đơn mô phỏng · {item.lines.reduce((sum, line) => sum + line.quantity, 0)} sản phẩm</small></span><strong>{formatOrderMoney(item.total)}</strong><UiIcon name="arrowRight" size={19} /></button></li>)}</ul> : <OrderEmpty />}</section>}
  </section></AppShell>;
};
