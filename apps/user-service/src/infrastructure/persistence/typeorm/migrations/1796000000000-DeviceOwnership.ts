import { MigrationInterface, QueryRunner } from 'typeorm';
export class DeviceOwnership1796000000000 implements MigrationInterface {
  name='DeviceOwnership1796000000000';
  async up(q:QueryRunner):Promise<void>{
    await q.query(`CREATE TABLE identity_access.device_ownership (
      device_id varchar(100) PRIMARY KEY,
      owner_id uuid NOT NULL REFERENCES identity_access.users(id) ON DELETE RESTRICT,
      label varchar(120) NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
    await q.query('CREATE INDEX device_ownership_owner_idx ON identity_access.device_ownership(owner_id)');
  }
  async down(q:QueryRunner):Promise<void>{
    await q.query('DROP TABLE identity_access.device_ownership');
  }
}
