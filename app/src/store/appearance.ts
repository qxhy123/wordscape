import "../styles/appearance.css";
import { store, type Settings } from "./store";

/** Mirror the illustration and English-font settings onto <html> so CSS can restyle every view. */
function apply({ imageStyle, fontStyle }: Settings) {
  const root = document.documentElement.dataset;
  if (root.imageStyle !== imageStyle) root.imageStyle = imageStyle;
  if (root.fontStyle !== fontStyle) root.fontStyle = fontStyle;
}

if (typeof document !== "undefined") {
  apply(store.get().settings);
  store.subscribe(() => apply(store.get().settings));
}
