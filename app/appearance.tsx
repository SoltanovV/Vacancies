import {LayoutGrid,List,Monitor,Moon,Sun} from "lucide-react";
import type {ReactNode} from "react";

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

type AppearanceOption<T> = {value: T; label: string; icon: ReactNode};

function AppearanceChoice<T extends string>({name, label, value, options, onChange}: {
  name: string;
  label: string;
  value: T;
  options: AppearanceOption<T>[];
  onChange: (value: T) => void;
}) {
  return <div className="appearance-choice">
    <span className="appearance-label" id={name}>{label}</span>
    <div className="appearance-options" role="radiogroup" aria-labelledby={name}>
      {options.map(option => <label className="appearance-option" key={option.value}>
        <input type="radio" name={name} value={option.value} checked={value === option.value}
          onChange={() => onChange(option.value)}/>
        <span className="appearance-option-face">
          {option.icon}
          {option.label}
        </span>
      </label>)}
    </div>
  </div>;
}

export default function AppearanceControls({layout,palette,theme,changeLayout,changePalette,changeTheme}: AppearanceControlsProps) {
  return <section className="panel appearance-panel" aria-labelledby="appearance-heading">
    <h2 id="appearance-heading">Внешний вид</h2>
    <p className="muted">Изменения применяются сразу и сохраняются в этом браузере.</p>
    <AppearanceChoice<Theme> name="appearance-theme" label="Тема" value={theme} onChange={changeTheme} options={[
      {value: "system", label: "Как в системе", icon: <Monitor size={17} aria-hidden="true"/>},
      {value: "light", label: "Светлая", icon: <Sun size={17} aria-hidden="true"/>},
      {value: "dark", label: "Тёмная", icon: <Moon size={17} aria-hidden="true"/>}
    ]}/>
    <AppearanceChoice<Layout> name="appearance-layout" label="Вид вакансий" value={layout} onChange={changeLayout} options={[
      {value: "list", label: "Список", icon: <List size={17} aria-hidden="true"/>},
      {value: "cards", label: "Карточки", icon: <LayoutGrid size={17} aria-hidden="true"/>}
    ]}/>
    <AppearanceChoice<Palette> name="appearance-palette" label="Цветовая палитра" value={palette} onChange={changePalette} options={[
      {value: "indigo", label: "Индиго", icon: <span className="palette-swatch" data-palette="indigo" aria-hidden="true"/>},
      {value: "green", label: "Тёплая зелёная", icon: <span className="palette-swatch" data-palette="green" aria-hidden="true"/>}
    ]}/>
  </section>;
}
