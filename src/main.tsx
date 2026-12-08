import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/dm-sans/wght.css';
import '@fontsource-variable/newsreader/wght.css';
import './styles/motion.css';
import './styles/tokens.css';
import './styles/app.css';
import './styles/ambience.css';
import './styles/rhythm.css';
import './styles/navigation.css';
import './styles/textLayer.css';
import './styles/annotations.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode><App /></StrictMode>,
);
