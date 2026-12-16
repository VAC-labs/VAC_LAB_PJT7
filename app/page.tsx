import Script from "next/script";
import Topbar from "@/components/Topbar";
import { FILTER_MENU_HTML, MAIN_HTML } from "@/lib/markup";

/** 본문은 원본 화면 구조를 그대로 쓰고, 동작은 public/vaas/app.js 가 담당 */
export default function Page() {
  return (
    <>
      <Topbar />
      <main dangerouslySetInnerHTML={{ __html: MAIN_HTML }} />
      <div dangerouslySetInnerHTML={{ __html: FILTER_MENU_HTML }} />
      <Script src="/vaas/app.js" strategy="afterInteractive" />
    </>
  );
}
