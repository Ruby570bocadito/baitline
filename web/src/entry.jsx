import { createRoot } from 'react-dom/client';
import { LangProvider } from './i18n.jsx';
import './styles/base.css';
import './styles/themes.css';

export const mount = (Page) => createRoot(document.getElementById('root')).render(<LangProvider><Page /></LangProvider>);
