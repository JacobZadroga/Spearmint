interface ToastMessage {
  id: number
  message: string
  type: 'success' | 'error'
}

export function useToast() {
  const messages = useState<ToastMessage[]>('toast-messages', () => [])

  function show(message: string, type: ToastMessage['type'] = 'success') {
    const id = Date.now() + Math.random()
    messages.value.push({ id, message, type })
    setTimeout(() => dismiss(id), 4000)
  }

  function dismiss(id: number) {
    messages.value = messages.value.filter(message => message.id !== id)
  }

  return { messages, show, dismiss }
}
