"use client";

import { useState } from "react";
import Logo from "./Logo";
import MenuDrawer from "./MenuDrawer";
import { HEADER_NOTE } from "@/lib/menu";

export default function Topbar() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <header className="topbar">
        <button className="logo-btn" onClick={() => setOpen(true)} aria-label="메뉴 열기">
          <Logo />
        </button>
        <span className="divider" />
        <h1>부동산 실거래가 분석</h1>
        <span className="company">{HEADER_NOTE}</span>
      </header>
      <MenuDrawer open={open} onClose={() => setOpen(false)} />
    </>
  );
}
