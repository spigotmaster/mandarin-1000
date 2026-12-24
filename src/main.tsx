import { createRoot } from 'react-dom/client';
import '@fontsource-variable/overpass';
import './ui/style.css';
import { course } from './course';
import { loadContent } from './content/raw';

document.documentElement.classList.add(`course-${course.id}`);
void loadContent(course.id).then(() => import('./App')).then(({ App }) => createRoot(document.getElementById('root')!).render(<App />));
