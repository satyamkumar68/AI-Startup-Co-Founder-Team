# ==============================================================================
# Multi-Stage Production Dockerfile for AI Startup Co-Founder Team Frontend
# Stage 1: Build Vite React SPA
# Stage 2: Serve via Nginx Alpine
# ==============================================================================

# Stage 1: Build
FROM node:20-alpine AS builder

WORKDIR /app

# Install package dependencies
COPY package.json package-lock.json* ./
RUN npm ci --ignore-scripts || npm install

# Copy source files and compile production bundle
COPY . .
RUN npm run build

# Stage 2: Serve
FROM nginx:1.27-alpine

# Remove default nginx static assets
RUN rm -rf /usr/share/nginx/html/*

# Copy compiled SPA from builder stage
COPY --from=builder /app/dist /usr/share/nginx/html

# Copy custom Nginx SPA configuration
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget --quiet --tries=1 --spider http://localhost:80/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
