import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import './feedback.scss'

// 界面内的轻提示与确认对话框，替代原生 alert/confirm。
// FeedbackHost 在应用根部挂载一次，toast/appConfirm 可在任意模块（含非组件代码）调用。

interface ToastItem {
  id: number
  message: string
}

interface ConfirmState {
  message: string
  warning?: string
  destructive?: boolean
  confirmText: string
  cancelText: string
  resolve: (ok: boolean) => void
}

export interface ConfirmOptions {
  confirmText?: string
  cancelText?: string
  warning?: string // 红字提醒（如会替换已有结果），显示在正文下面
  destructive?: boolean // 不可逆的操作放在取消右侧，与上一步的「继续」错开
}

interface HostApi {
  showToast(message: string, duration: number): void
  showConfirm(state: ConfirmState): void
}

let hostApi: HostApi | null = null

export function toast(message: string, duration = 3000): void {
  if (hostApi) {
    hostApi.showToast(message, duration)
  } else {
    window.alert(message) // Host 未挂载时兜底
  }
}

export function appConfirm(message: string, options: ConfirmOptions = {}): Promise<boolean> {
  const { confirmText = '确定', cancelText = '取消', warning } = options
  if (!hostApi) {
    return Promise.resolve(window.confirm(warning ? `${message}\n\n${warning}` : message)) // Host 未挂载时兜底
  }
  return new Promise<boolean>(resolve => {
    hostApi!.showConfirm({ message, warning, confirmText, cancelText, destructive: options.destructive, resolve })
  })
}

let toastSeed = 0

export function FeedbackHost() {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)

  // 两次确认可能复用同一个节点，每一步都重新聚焦取消，避免按住回车直接清空。
  useLayoutEffect(() => {
    if (!confirmState) return
    const previous = document.activeElement
    cancelRef.current?.focus()
    // 点击说明文字后焦点可能离开弹窗，此时仍要拦住 Tab 和 Escape。
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation()
        // 「仅引用」等选项也会触发操作，不能当作取消。
        if (confirmState?.cancelText === '取消') {
          confirmState.resolve(false)
          setConfirmState(null)
        }
      } else if (event.key === 'Tab') {
        event.preventDefault()
        const next = document.activeElement === cancelRef.current ? confirmRef : cancelRef
        next.current?.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true })
    }
  }, [confirmState])

  useEffect(() => {
    hostApi = {
      showToast(message, duration) {
        const id = ++toastSeed
        setToasts(prev => [...prev, { id, message }])
        setTimeout(() => {
          setToasts(prev => prev.filter(t => t.id !== id))
        }, duration)
      },
      showConfirm(state) {
        setConfirmState(state)
      },
    }
    return () => {
      hostApi = null
    }
  }, [])

  function closeConfirm(ok: boolean) {
    confirmState?.resolve(ok)
    setConfirmState(null)
  }

  return (
    <div className="feedback-host">
      {toasts.length > 0 && (
        <div className="toast-stack">
          {toasts.map(t => (
            <div className="toast-item" key={t.id}>{t.message}</div>
          ))}
        </div>
      )}
      {confirmState && (
        <div className="confirm-mask">
          <div className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-message">
            <p className="confirm-message" id="confirm-message">{confirmState.message}</p>
            {confirmState.warning && <p className="confirm-warning" role="alert">{confirmState.warning}</p>}
            <div className={'confirm-btns' + (confirmState.destructive ? ' destructive' : '')}>
              <button ref={confirmRef} type="button" className="primary" onClick={() => closeConfirm(true)}>{confirmState.confirmText}</button>
              <button ref={cancelRef} type="button" onClick={() => closeConfirm(false)}>{confirmState.cancelText}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
