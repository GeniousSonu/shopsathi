import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import './i18n';
import App from './App';

describe('App M0 smoke', () => {
  it('renders ShopSathi title and switches languages', async () => {
    render(<App />);
    expect(await screen.findByText('Welcome to ShopSathi')).toBeInTheDocument();
    expect(screen.getByText('ShopSathi')).toBeInTheDocument();

    const select = screen.getByLabelText('Language');
    fireEvent.change(select, { target: { value: 'hi' } });

    expect(await screen.findByText('ShopSathi में आपका स्वागत है')).toBeInTheDocument();

    fireEvent.change(select, { target: { value: 'en' } });
    expect(await screen.findByText('Welcome to ShopSathi')).toBeInTheDocument();
  });
});
