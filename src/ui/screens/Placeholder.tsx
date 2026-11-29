import { Header } from '../components/Header';
import ui from '../ui.module.css';

export function Placeholder({ title, text }: { title: string; text: string }) {
  return (
    <>
      <Header title={title} />
      <section className={ui.section}>
        <p className={ui.muted} style={{ margin: 0 }}>
          {text}
        </p>
      </section>
    </>
  );
}
