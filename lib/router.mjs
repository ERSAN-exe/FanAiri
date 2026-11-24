export class Router {
  constructor() {
    this.routes = [];
  }

  add(method, pattern, handler) {
    const keys = [];
    const source = pattern
      .split('/')
      .map((segment) => {
        if (segment.startsWith(':')) {
          keys.push(segment.slice(1));
          return '([^/]+)';
        }
        return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      })
      .join('/');
    this.routes.push({
      method: method.toUpperCase(),
      regex: new RegExp(`^${source}/?$`),
      keys,
      handler,
    });
  }

  get(pattern, handler) {
    this.add('GET', pattern, handler);
    return this;
  }

  post(pattern, handler) {
    this.add('POST', pattern, handler);
    return this;
  }

  delete(pattern, handler) {
    this.add('DELETE', pattern, handler);
    return this;
  }

  match(method, pathname) {
    for (const route of this.routes) {
      if (route.method !== method) continue;
      const found = route.regex.exec(pathname);
      if (!found) continue;
      const params = {};
      route.keys.forEach((key, index) => {
        try {
          params[key] = decodeURIComponent(found[index + 1]);
        } catch {
          params[key] = found[index + 1];
        }
      });
      return { handler: route.handler, params };
    }
    return null;
  }
}
