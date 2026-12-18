import { createRoot } from 'react-dom/client'; import App from './App.jsx'; import './styles.css';
import './glass.css'; // Liquid Glass look, loaded after styles.css
createRoot(document.getElementById('root')).render(<App />);
