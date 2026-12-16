/* Onlayn bağlantı: PeerJS (WebRTC). Otağı yaradan oyunçu "host" olur,
 * oyun məntiqi onun brauzerində işləyir, digərləri hərəkət göndərir. */
(function (g) {
  'use strict';
  const PREFIX = 'durak-az-v1-';
  const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const genCode = () => Array.from({ length: 5 }, () => ALPH[Math.floor(Math.random() * ALPH.length)]).join('');

  function host(handlers, tries = 0) {
    const code = genCode();
    const peer = new Peer(PREFIX + code);
    peer.on('open', () => handlers.onOpen(code, peer));
    peer.on('connection', (conn) => {
      conn.on('open', () => handlers.onConn(conn));
      conn.on('data', (msg) => handlers.onData(conn, msg));
      conn.on('close', () => handlers.onClose(conn));
      conn.on('error', () => handlers.onClose(conn));
    });
    peer.on('error', (e) => {
      if (e.type === 'unavailable-id' && tries < 5) { peer.destroy(); host(handlers, tries + 1); }
      else handlers.onError(e);
    });
    peer.on('disconnected', () => { try { peer.reconnect(); } catch (_) { /* ignore */ } });
    return peer;
  }

  function join(code, handlers) {
    const peer = new Peer();
    peer.on('open', () => {
      const conn = peer.connect(PREFIX + code.toUpperCase(), { reliable: true });
      conn.on('open', () => handlers.onOpen(conn, peer));
      conn.on('data', (msg) => handlers.onData(msg));
      conn.on('close', () => handlers.onClose());
    });
    peer.on('error', (e) => handlers.onError(e));
    return peer;
  }

  g.DurakNet = { host, join };
})(window);
