import { useEffect } from 'react';
import deskHero from './art/desk-hero.svg?raw';
import heroNight from './art/hero-night.svg?raw';
import { Ornament } from './Ornament';
import { markSeen } from './ornamentMemory';
import './WelcomeScene.css';
import './ornaments.css';

export default function WelcomeScene({ name, still }: { name: 'desk-hero' | 'hero-night'; still: boolean }) {
  useEffect(() => { markSeen('desk-hero'); }, []);
  return <Ornament svg={name === 'hero-night' ? heroNight : deskHero} name={name} still={still} />;
}
