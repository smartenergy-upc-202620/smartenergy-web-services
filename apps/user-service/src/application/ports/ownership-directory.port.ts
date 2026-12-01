export const OWNERSHIP_DIRECTORY=Symbol('OWNERSHIP_DIRECTORY');
export interface OwnedDevice {deviceId:string;ownerId:string;label:string}
export interface DirectoryUser {id:string;email:string;role:string;createdAt:Date}
export interface OwnershipDirectory {
  devices(ownerId?:string):Promise<OwnedDevice[]>;
  users():Promise<DirectoryUser[]>;
  reserveReading(operatorId:string,operationId:string,fingerprint:string):Promise<{created:boolean;fingerprint:string;result:Record<string,unknown>|null}>;
  finishReading(operatorId:string,operationId:string,fingerprint:string,result:Record<string,unknown>):Promise<boolean>;
  assign(ownerId:string,label:string):Promise<OwnedDevice|null>;
}
