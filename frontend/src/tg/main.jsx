// 188: Telegram mini-ilova uchun alohida, yengil kirish nuqtasi — asosiy CRM kodi yuklanmaydi
import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource/onest/400.css";
import "@fontsource/onest/500.css";
import "@fontsource/onest/600.css";
import "@fontsource/onest/700.css";
import "@fontsource/onest/800.css";
import TgKassa from "./TgKassa.jsx";
import TgPick from "./TgPick.jsx";

ReactDOM.createRoot(document.getElementById("root")).render(<React.StrictMode>{/^\/tg\/tanlash/.test(window.location.pathname) ? <TgPick /> : <TgKassa />}</React.StrictMode>);
