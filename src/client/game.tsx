import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
const APP_NAME = 'Crowd Line';

const App = () => <h1>{APP_NAME}</h1>;

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
