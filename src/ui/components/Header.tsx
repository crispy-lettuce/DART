import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import ui from '../ui.module.css';
import { IconBack } from './Icons';

export function Header({ title, back, children }: { title: ReactNode; back?: string; children?: ReactNode }) {
  const navigate = useNavigate();
  return (
    <header className={ui.header}>
      {back !== undefined && (
        <button type="button" className={ui.iconButton} aria-label="Back" onClick={() => void navigate(back)}>
          <IconBack />
        </button>
      )}
      <h1 className={ui.headerTitle}>{title}</h1>
      {children}
    </header>
  );
}
