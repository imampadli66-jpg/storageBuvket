module.exports = {
  apps: [
    {
      name: 'edubucket-storage',
      script: 'server.ts',
      interpreter: 'node',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        PORT: 3000,
        STORAGE_DIR: './storage',
        MAX_FILE_SIZE_MB: 25,
      },
    },
  ],
};
