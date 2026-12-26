import { useEffect } from 'react';
import deskHero from './art/desk-hero.svg?raw';
import heroNight from './art/hero-night.svg?raw';
import { Ornament } from './Ornament';
import { markSeen } from './ornamentMemory';
import './WelcomeScene.css';
import './ornaments.css';

export default function WelcomeScene({ name, replay }: { name: 'desk-hero' | 'hero-night'; replay: boolean }) {
  // The night scene leaves the full desk entrance available for Light or Sepia.
  useEffect(() => { if (name === 'desk-hero') markSeen('desk-hero'); }, [name]);
  return <Ornament svg={name === 'hero-night' ? heroNight : deskHero} name={name} data-replay={replay ? 'true' : undefined} />;
}
