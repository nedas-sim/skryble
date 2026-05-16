import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { GameProvider } from './contexts/GameContext';
import Home from './pages/Home';
import Room from './pages/Room';
import Results from './pages/Results';
import './index.css';

export default function App() {
  return (
    <GameProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/room/:code" element={<Room />} />
          <Route path="/room/:code/results" element={<Results />} />
        </Routes>
      </BrowserRouter>
    </GameProvider>
  );
}
