const path = require('path');

module.exports = {
  apps: [
    {
      name: 'konenekoh-clinica',
      script: path.resolve(__dirname, '../server/index.js'),
      cwd: path.resolve(__dirname, '..'),
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      windowsHide: true,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        PORT: 5001,
      },
    },
  ],
};
