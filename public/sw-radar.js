/* SilentMate Background Radar Service Worker Hooks */

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      for (var i = 0; i < clientList.length; i++) {
        var client = clientList[i];
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow('/');
      }
    })
  );
});

self.addEventListener('periodicsync', function (event) {
  if (event.tag === 'silentmate-match-radar') {
    event.waitUntil(
      fetch('https://lichess.org/api/broadcast?nb=4')
        .then(function (res) {
          if (!res.ok) return null;
          return res.text();
        })
        .then(function (raw) {
          if (!raw) return;
          var lines = raw.trim().split('\n');
          if (lines.length === 0) return;
          var first = JSON.parse(lines[0]);
          var tourName = (first && first.tour && first.tour.name) || 'Live Chess Broadcast';
          var finishedRound =
            first &&
            Array.isArray(first.rounds) &&
            first.rounds.find(function (r) {
              return r && r.finished;
            });
          if (finishedRound && self.registration && self.registration.showNotification) {
            return self.registration.showNotification('SilentMate Live Radar', {
              body: tourName + ' — ' + (finishedRound.name || 'Round Update Ready'),
              icon: '/pwa-192x192.png',
              tag: 'silentmate_bg_' + (finishedRound.id || 'round'),
            });
          }
        })
        .catch(function () {})
    );
  }
});
