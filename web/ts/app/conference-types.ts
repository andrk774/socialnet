export interface RoomPerson {id:number;name:string;client:string;zone:number;seen:number;viewer:boolean;mic:boolean;camera:boolean;hand:boolean;mute_version:number;camera_version:number;record_consent:boolean;broadcast_consent:boolean}
export interface RoomEntry {id:number;user:number;name:string;text:string;zone:number;at:number}
export interface RoomSignal {from:string;to:string;type:"offer"|"answer";sdp:string;key:string;at:number}
export interface RoomState {
 lobby?:boolean;
 queue?:{id:number;name:string;status:"pending"|"approved"|"denied"}[];
 board?:import("./meeting-board.js").MeetingCard[];
 revision:number;title:string;owner:number;ended:boolean;people:RoomPerson[];zones:{id:number;name:string}[];signals:RoomSignal[];chat:RoomEntry[];captions:RoomEntry[];reactions:RoomEntry[];recording:string;broadcast:string;broadcast_title:string;broadcast_description:string;watch:{video:string;position:number;playing:boolean;at:number;zone:number}|null}
export interface RoomResponse {id:string;conversation_id:number;room:RoomState;server_time:number;max_speakers:number;max_viewers:number}
export type RoomAction = Record<string,unknown> & {action:string};
export const list = <T>(value:T[]|null|undefined):T[]=>value||[];
