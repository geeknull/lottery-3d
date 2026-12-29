// 话筒接入。只读取实时音量，不录音、不保存、不上传。
import { openContext } from './lottery-audio-core'
import { samplesToDb } from './shout-meter'

export type ShoutMicError = 'insecure' | 'denied' | 'missing' | 'failed'
export interface ShoutMic {
  read(): number // dBFS
  close(): void
}

export const SHOUT_MIC_MESSAGES: Record<ShoutMicError, string> = {
  insecure: '当前网址不能使用话筒，请改用 https 或本机地址打开。抽奖仍可手动停止',
  denied: '没有话筒权限，请在浏览器地址栏允许后重试。抽奖仍可手动停止',
  missing: '没有找到话筒，请接好后重试。抽奖仍可手动停止',
  failed: '话筒未能启动，请重试。抽奖仍可手动停止',
}

export async function openShoutMic(onLost: () => void): Promise<ShoutMic | ShoutMicError> {
  // 内网 HTTP 下浏览器不提供 mediaDevices。
  if (!navigator.mediaDevices?.getUserMedia) return 'insecure'
  let stream: MediaStream
  try {
    // 消除回声，减少现场音箱里的配乐被算成喊声。自动增益会抹平音量差，必须关闭。
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false },
    })
  } catch (error) {
    const name = error instanceof DOMException ? error.name : ''
    if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied'
    return name === 'NotFoundError' || name === 'OverconstrainedError' ? 'missing' : 'failed'
  }
  const release = () => stream.getTracks().forEach(track => track.stop())
  const ctx = openContext()
  if (!ctx) {
    release()
    return 'failed'
  }
  try {
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 2048
    ctx.createMediaStreamSource(stream).connect(analyser)
    const samples = new Float32Array(analyser.fftSize)
    stream.getAudioTracks()[0]?.addEventListener('ended', onLost)
    return {
      read() {
        analyser.getFloatTimeDomainData(samples)
        return samplesToDb(samples)
      },
      close() {
        release()
        void ctx.close().catch(() => {})
      },
    }
  } catch {
    release()
    void ctx.close().catch(() => {})
    return 'failed'
  }
}
