import {LayoutGrid,List,SunMoon} from "lucide-react";

export type Layout = "list" | "cards";
export type Theme = "system" | "light" | "dark";

export function readAppearance() {
  const {layout,theme} = document.documentElement.dataset;
  return {
    layout: (layout==="cards" ? "cards" : "list") as Layout,
    theme: (theme==="light" || theme==="dark" ? theme : "system") as Theme
  };
}

export function setAppearance<K extends "theme"|"layout">(key:K,value:ReturnType<typeof readAppearance>[K]) {
  document.documentElement.dataset[key]=value;
  try { localStorage.setItem("otklik."+key,value); }
  catch { /* The active appearance stays usable without storage. */ }
}

type AppearanceControlsProps = {
  layout: Layout;
  theme: Theme;
  changeLayout: (value: Layout) => void;
  changeTheme: (value: Theme) => void;
};

export default function AppearanceControls({layout,theme,changeLayout,changeTheme}: AppearanceControlsProps) {
  return <div className="appearance-controls">
    <div className="view-switch" role="group" aria-label="Вид ленты">
      <button type="button" aria-label="Рабочий список" aria-pressed={layout==="list"} onClick={()=>changeLayout("list")}>
        <List size={17} aria-hidden="true"/><span>Список</span>
      </button>
      <button type="button" aria-label="Лента карточек" aria-pressed={layout==="cards"} onClick={()=>changeLayout("cards")}>
        <LayoutGrid size={16} aria-hidden="true"/><span>Карточки</span>
      </button>
    </div>
    <div className="theme-switch">
      <SunMoon size={16} aria-hidden="true"/>
      <select aria-label="Цветовая тема" value={theme} onChange={event=>changeTheme(event.target.value as Theme)}>
        <option value="system">Как в системе</option>
        <option value="light">Светлая</option>
        <option value="dark">Тёмная</option>
      </select>
    </div>
  </div>;
}
