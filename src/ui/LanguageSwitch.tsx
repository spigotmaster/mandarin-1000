import { course, courses, switchTo } from '../course';

export const LanguageSwitch = () => (
  <div className="langs" role="group" aria-label="Language">
    {Object.values(courses).map((c) => (
      <button key={c.id} type="button" aria-pressed={c.id === course.id} onClick={() => c.id !== course.id && switchTo(c.id)}>{c.name}</button>
    ))}
  </div>
);
