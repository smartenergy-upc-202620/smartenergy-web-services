export const OWNERSHIP_DIRECTORY=Symbol('OWNERSHIP_DIRECTORY');
export interface OwnedDevice {deviceId:string;ownerId:string;label:string}
export interface DirectoryUser {id:string;email:string;role:string;createdAt:Date}
export interface OwnershipDirectory {
  devices(ownerId?:string):Promise<OwnedDevice[]>;
  users():Promise<DirectoryUser[]>;
  assign(ownerId:string,label:string):Promise<OwnedDevice|null>;
}
