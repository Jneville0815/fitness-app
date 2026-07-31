import axios from 'axios'

// Set REACT_APP_BACKEND_URL to point the app at a different API — a local
// `go run` on :2000, the backend Service inside the cluster, or a deployed
// gateway. Defaults to local so `npm start` works with no configuration,
// which replaces the old hardcoded URL and `localTesting` boolean.
export const backend_url =
    process.env.REACT_APP_BACKEND_URL || 'http://localhost:2000/api'

export default axios.create({
    baseURL: backend_url,
})
