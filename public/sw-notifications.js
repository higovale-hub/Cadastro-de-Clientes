// Trata cliques em notificações de vencimento disparadas via Service Worker (PWA).
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const urlDestino = (event.notification.data && event.notification.data.url) || '/clientes'

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((janelas) => {
      for (const janela of janelas) {
        if ('focus' in janela) {
          janela.focus()
          if ('navigate' in janela) {
            return janela.navigate(urlDestino)
          }
          return janela
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(urlDestino)
      }
      return undefined
    }),
  )
})
