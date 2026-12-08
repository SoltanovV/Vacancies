(() => {
  const page = document.documentElement;
  try {
    const theme = localStorage.getItem("otklik.theme");
    const layout = localStorage.getItem("otklik.layout");
    page.dataset.theme = theme === "light" || theme === "dark" ? theme : "system";
    page.dataset.layout = layout === "cards" ? "cards" : "list";
  } catch {
    page.dataset.theme = "system";
    page.dataset.layout = "list";
  }
})();
