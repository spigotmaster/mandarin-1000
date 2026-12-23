import { createRoot } from 'react-dom/client';
import '@fontsource-variable/overpass';
import './ui/style.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(<App />);
