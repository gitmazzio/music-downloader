# DJ Music Downloader

Webapp locale per scaricare tracce da SoundCloud partendo da playlist Spotify, con match semi-automatico.

## Setup (una tantum)

### 1. Installa scdl

```bash
brew install pipx
pipx ensurepath
pipx install scdl
```

Verifica: `scdl --version`. Se `scdl` non è nel PATH, imposta `SCDL_BIN` in `.env.local` con il path completo.

### 2. Crea l'app Spotify Developer

1. Vai su https://developer.spotify.com/dashboard → **Create app**
2. Nome: qualunque cosa. Redirect URI: `http://127.0.0.1:3000/api/auth/spotify/callback`
3. APIs: spunta **Web API**
4. Salva → copia **Client ID** e **Client secret**

### 3. Configura `.env.local`

```bash
cp .env.local.example .env.local
# poi apri .env.local e incolla CLIENT_ID e CLIENT_SECRET
```

### 4. Installa dipendenze e avvia

```bash
npm install
npm run dev
```

Apri http://127.0.0.1:3000 → clicca **Connetti Spotify** → autorizza.

## Workflow d'uso

1. Aggiungi canzoni alla tua playlist su Spotify (come fai già)
2. Sulla webapp, clicca la playlist → vedi tutte le tracce
3. Per ogni traccia "pending": **Cerca su SoundCloud** → scegli il match giusto tra i risultati. Lo stato diventa **matched**
4. Premi **⬇ Scarica N confermate** → scdl scarica tutte le tracce matched non ancora scaricate
5. La prossima volta che aggiungi tracce a Spotify: torna sulla webapp, clicca di nuovo la playlist (sincronizza), matcha le nuove, scarica. **L'incrementale è automatico** — chi è già `downloaded` viene saltato.

## Dove finiscono i file

Default: `~/Music/DJ`. Cambia con `DOWNLOAD_DIR` in `.env.local`.

## Stato salvato

Tutto in `data/`:
- `data/auth.json` — token Spotify (refresh automatico)
- `data/playlists/<playlist_id>.json` — stato di ogni playlist (track Spotify ↔ match SoundCloud ↔ status ↔ file scaricato)

Puoi ispezionarli/editarli a mano. Sono nel `.gitignore`.

## Stati di una traccia

- `pending` — appena sincronizzata da Spotify, nessun match scelto
- `matched` — hai scelto la versione SoundCloud, pronta per il download
- `downloading` — in corso
- `downloaded` — file scaricato, path salvato
- `skipped` — saltata manualmente
- `error` — download fallito (vedi messaggio nella riga)

## Troubleshooting

- **scdl mancante**: la status bar in alto te lo segnala. Reinstalla con `pipx install scdl`.
- **SoundCloud client_id**: si auto-risolve scrapando soundcloud.com (come fa scdl). Se SoundCloud cambia layout, va aggiornato `lib/soundcloud.ts`.
- **Token Spotify scaduto**: il refresh è automatico. Se rompe, cancella `data/auth.json` e riconnetti.
