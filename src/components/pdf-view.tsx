// Native PDF viewer. The web build uses pdf-view.web.tsx instead, because react-native-pdf
// imports native-only internals that break web/server bundling.
export { default as PdfView } from 'react-native-pdf';
