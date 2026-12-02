module.exports = {
  apps: [
    /**
     * 🚀 PROD
     *
     * One instance, on purpose: the rate limiter and the abuse tracker (lib/security) keep
     * their state in memory, so several processes would each have their own counters. Before
     * raising `instances`, move that state to Redis or to Cloudflare rate limiting rules.
     */
    {
      name: 'quotes',
      script: 'node_modules/next/dist/bin/next',
      args: 'start -p 3031',

      instances: 1,
      exec_mode: 'fork',
      watch: false,
      autorestart: true,
      max_memory_restart: '1G',
      min_uptime: '10s',
      max_restarts: 10,
      restart_delay: 4000,

      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      error_file: './logs/prod-error.log',
      out_file: './logs/prod-out.log',
      log_file: './logs/prod-combined.log',
      merge_logs: true,
      time: true,

      env: {
        NODE_ENV: 'production',
        PORT: 3031,
      },
    },
  ],
};
