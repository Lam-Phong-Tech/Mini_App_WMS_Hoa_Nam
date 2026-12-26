import { AppShell } from "@/components/app-shell";
import { RailSkeleton } from "@/components/catalogue/catalogue-feedback";
import { HeroSkeleton } from "@/components/home-hero-carousel";
import { HomeResume } from "@/components/home-resume";
import { HomeSearch } from "@/components/home-search";
import { getFoundationRoute } from "@/routes";

/** Chỗ của "Hôm nay bạn làm gì?" trong lúc danh mục chưa về. */
export const JobsSkeleton = () => <section className="home-jobs" aria-busy="true" aria-label="Đang tải danh mục">
  <div className="order-section-heading"><h2>Hôm nay bạn làm gì?</h2></div>
  <div className="home-jobs__rail" aria-hidden="true">{[0, 1, 2].map((index) => <span key={index} className="home-job home-job--wait" />)}</div>
</section>;

/** Khung chờ trang chủ: đúng thứ tự và chiều cao của trang thật, phần nào về trước thì thay tại chỗ, không xô phần khác. */
export const HomeWaiting = () => <AppShell route={getFoundationRoute("home")}>
  <HeroSkeleton />
  <div className="stage-sheet">
    <HomeSearch />
    <JobsSkeleton />
    <HomeResume booting />
    <section className="home-best-section">
      <div className="order-section-heading"><h2>Sản phẩm bán chạy</h2></div>
      <RailSkeleton />
    </section>
  </div>
</AppShell>;
