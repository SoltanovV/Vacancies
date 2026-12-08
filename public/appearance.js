(() => {
  const page = document.documentElement;
  try {
    const theme = localStorage.getItem("otklik.theme");
    const layout = localStorage.getItem("otklik.layout");
    page.dataset.theme = theme === "light" || theme === "dark" ? theme : "system";
    page.dataset.layout = layout === "cards" ? "cards" : "list";
    const palette = localStorage.getItem("otklik.palette");
    if (palette === "green" || palette === "indigo") {
      page.dataset.palette = palette;
    } else {
      page.dataset.palette = layout === "cards" ? "green" : "indigo";
      // Preserve the colors previously inferred from the saved view.
      localStorage.setItem("otklik.palette", page.dataset.palette);
    }
  } catch {
    page.dataset.theme ??= "system";
    page.dataset.layout ??= "list";
    page.dataset.palette ??= "indigo";
  }
})();
