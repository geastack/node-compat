export function waitForListening(child, port, timeoutMs) {
  const banner = `gea-node: listening on http://127.0.0.1:${port}`
  return new Promise((accept, reject) => {
    let output = ''
    const finish = (error) => {
      clearTimeout(timer)
      child.stderr.off('data', onData)
      child.off('error', finish)
      child.off('exit', onExit)
      if (error === undefined) accept()
      else reject(error)
    }
    const onData = (chunk) => {
      output += chunk
      if (output.includes(banner)) finish()
    }
    const onExit = (code, signal) => finish(new Error(`server exited (${code ?? signal}) before listening on port ${port}: ${output}`))
    const timer = setTimeout(() => {
      child.kill()
      finish(new Error(`server not listening on port ${port} after ${timeoutMs} ms: ${output}`))
    }, timeoutMs)
    child.stderr.on('data', onData)
    child.once('error', finish)
    child.once('exit', onExit)
  })
}
