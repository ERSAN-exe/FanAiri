(function () {
  const FA = (window.FA = window.FA || {});

  async function request(path, options = {}) {
    const { method = 'GET', body, signal } = options;
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    let response;
    try {
      response = await fetch(path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: 'same-origin',
        signal,
      });
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      const offline = new Error('暂时无法连接，请稍后再试');
      offline.code = 'network_error';
      throw offline;
    }

    let payload = null;
    const text = await response.text();
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = null;
      }
    }

    if (!response.ok) {
      const error = new Error((payload && payload.error) || `请求失败（${response.status}）`);
      error.status = response.status;
      error.code = payload && payload.code;
      throw error;
    }
    return payload;
  }

  FA.api = {
    request,
    get(path, options) {
      return request(path, options);
    },
    post(path, body) {
      return request(path, { method: 'POST', body });
    },
    del(path) {
      return request(path, { method: 'DELETE' });
    },
  };
})();
