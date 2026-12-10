// Starred routes and stops, saved on the device with AsyncStorage.
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useContext, useEffect, useState } from 'react';

export type Favorite = { kind: 'route' | 'stop'; id: string; label: string };
type Favorites = { favorites: Favorite[]; isFavorite: (kind: Favorite['kind'], id: string) => boolean; toggle: (f: Favorite) => void };

const KEY = 'cityride:favorites';
const FavoritesContext = createContext<Favorites | null>(null);

export function FavoritesProvider({ children }: { children: React.ReactNode }) {
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((saved) => saved && setFavorites(JSON.parse(saved)))
      .catch(() => {}) // unreadable storage: start with no favorites
      .finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    if (loaded) AsyncStorage.setItem(KEY, JSON.stringify(favorites)).catch(() => {});
  }, [favorites, loaded]);

  const isFavorite = (kind: Favorite['kind'], id: string) => favorites.some((f) => f.kind === kind && f.id === id);
  const toggle = (f: Favorite) =>
    setFavorites((list) => (list.some((x) => x.kind === f.kind && x.id === f.id) ? list.filter((x) => !(x.kind === f.kind && x.id === f.id)) : [...list, f]));

  return <FavoritesContext.Provider value={{ favorites, isFavorite, toggle }}>{children}</FavoritesContext.Provider>;
}

export function useFavorites() {
  const ctx = useContext(FavoritesContext);
  if (!ctx) throw new Error('useFavorites must be used inside FavoritesProvider');
  return ctx;
}
