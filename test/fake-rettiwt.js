// Stands in for rettiwt-api in the bundle under test. Every call is sent to the
// test as a request to rettiwt.test, and the test answers it; see worker.ts.
const plain = (v) => (v instanceof ArrayBuffer ? { bytes: [...new Uint8Array(v)] } : v);

function service(name, config) {
  return new Proxy({}, {
    get(_, method) {
      if (method === "config") return config;
      if (typeof method !== "string" || method === "then") return undefined;
      return async (...args) => {
        const res = await fetch("https://rettiwt.test/", {
          method: "POST",
          body: JSON.stringify({ call: `${name}.${method}`, as: config.userId ?? "guest", args: args.map(plain) }),
        });
        const { result, error } = await res.json();
        if (error) throw Object.assign(new Error(error.message), error);
        return result;
      };
    },
  });
}

export class Rettiwt {
  constructor({ apiKey } = {}) {
    const use = () => {};
    const config = {
      userId: apiKey && atob(apiKey).match(/twid=u%3D(\d+);/)?.[1],
      instance: { interceptors: { request: { use }, response: { use } } },
    };
    for (const name of ["user", "tweet", "dm", "list"]) this[name] = service(name, config);
  }
}
