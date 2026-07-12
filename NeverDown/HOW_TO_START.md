# How to Start the NeverDown Project

The NeverDown project consists of a Python backend (API) and a Next.js frontend (web). You will need to start both of these separately to run the full application locally.

## 1. Start the Backend API

The backend is built with Python and uses `uvicorn` to serve the API.

1. Open a new terminal.
2. Ensure you are in the root directory (`NeverDown`).
3. Make sure you have installed the dependencies:
   ```bash
   pip install -e ".[dev]"
   ```
4. Start the backend development server directly:
   ```bash
   uvicorn api.main:app --reload --host 0.0.0.0 --port 8000
   ```
   This will start the API server on `http://localhost:8000`.

## 2. Start the Frontend Web App

The frontend is a Next.js application located in the `web` directory.

1. Open a second, separate terminal.
2. Navigate to the `web` directory from the project root:
   ```bash
   cd web
   ```
3. Install the required Node.js dependencies (if you haven't already):
   ```bash
   npm install
   ```
4. Start the Next.js development server:
   ```bash
   npm run dev
   ```
   This will start the web application on `http://localhost:3000`.

Once both servers are running, you can open your web browser and navigate to `http://localhost:3000` to interact with the application.
