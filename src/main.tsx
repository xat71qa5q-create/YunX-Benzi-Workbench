import { createRoot } from 'react-dom/client';
import '@fontsource-variable/noto-sans-sc';
import '@fontsource-variable/noto-serif-sc';
import './index.css';
import App from './App';
import { AdminGate } from './AdminGate';

const onAdminRoute = /^\/admin\/?$/.test(window.location.pathname);

createRoot(document.getElementById('root')!).render(onAdminRoute ? <AdminGate /> : <App />);
