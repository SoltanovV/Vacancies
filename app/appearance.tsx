import {LayoutGrid,List,Palette as PaletteIcon,SunMoon} from "lucide-react";

export type Layout = "list" | "cards";
export type Palette = "indigo" | "green";
export type Theme = "system" | "light" | "dark";

export function readAppearance() {
  const {layout,palette,theme} = document.documentElement.dataset;
  return {
    layout: (layout==="cards" ? "cards" : "list") as Layout,
    palette: (palette==="green" ? "green" : "indigo") as Palette,
    theme: (theme==="light" || theme==="dark" ? theme : "system") as Theme
  };
}

export function setAppearance<K extends keyof ReturnType<typeof readAppearance>>(key:K,value:ReturnType<typeof readAppearance>[K]) {
  document.documentElement.dataset[key]=value;
  try { localStorage.setItem("otklik."+key,value); }
  catch { /* The active appearance stays usable without storage. */ }
}

type AppearanceControlsProps = {
  layout: Layout;
  palette: Palette;
  theme: Theme;
  changeLayout: (value: Layout) => void;
  changePalette: (value: Palette) => void;
  changeTheme: (value: Theme) => void;
};

export default function AppearanceControls({layout,palette,theme,changeLayout,changePalette,changeTheme}: AppearanceControlsProps) {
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
      <PaletteIcon size={16} aria-hidden="true"/>
      <select aria-label="Цветовая палитра" value={palette} onChange={event=>changePalette(event.target.value as Palette)}>
        <option value="indigo">Индиго</option>
        <option value="green">Тёплая зелёная</option>
      </select>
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
