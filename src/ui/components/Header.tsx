import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import ui from '../ui.module.css';
import { IconBack } from './Icons';

export function Header({ title, back, children }: { title: ReactNode; back?: string; children?: ReactNode }) {
  const navigate = useNavigate();
  return (
    // A screen without a back arrow is a top-level one: under Modernist it gets the big page title.
    <header className={back === undefined ? `${ui.header} ${ui.pageHeader}` : ui.header}>
      {back !== undefined && (
        <button type="button" className={ui.iconButton} aria-label="Back" onClick={() => void navigate(back)}>
          <IconBack />
        </button>
      )}
      <h1 className={back === undefined ? `${ui.headerTitle} ${ui.pageTitle}` : ui.headerTitle}>{title}</h1>
      {children}
    </header>
  );
}
