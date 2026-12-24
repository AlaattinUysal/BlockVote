// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

contract Election {
    address public relay;
    bytes32 public electionId;
    uint64 public nominationStart;
    uint64 public votingStart;
    uint64 public votingEnd;
    bytes32 public definition;
    bytes32 public root;
    uint256 public count;
    uint256 public closedBlock;
    uint256 public candidates;
    bool public published;
    mapping(address => bool) public registered;
    mapping(address => bool) public nominated;
    mapping(bytes32 => bool) public names;
    mapping(bytes32 => bool) public candidateKeys;
    mapping(uint8 => address) public candidateOf;
    mapping(uint8 => bool) public contributed;
    mapping(address => bytes32) public used;
    mapping(bytes32 => bool) public unavailable;

    event Created(bytes32 id, string title, uint64 nomination, uint64 start, uint64 end);
    event Registered(address voter);
    event Candidate(uint8 seat, address voter, string name, string key, bytes signature);
    event Frozen(bytes32 digest, string data);
    event Spoiled(address voter, bytes32 cipher, bytes signature);
    event Cast(address voter, bytes32 digest, bytes32 cipher, string ballot, bytes signature);
    event Closed(uint256 count, bytes32 root);
    event Share(uint8 seat, string data, bytes signature);
    event Result(string data);
    modifier onlyRelay() {require(msg.sender == relay,"relay"); _;}
    constructor(bytes32 id,string memory title,uint64 nomination,uint64 start,uint64 end) {
        require(block.timestamp < nomination && nomination < start && start < end);
        relay=msg.sender; electionId=id; nominationStart=nomination; votingStart=start; votingEnd=end;
        emit Created(id,title,nomination,start,end);
    }
    function register(address voter) external onlyRelay {
        require(block.timestamp < nominationStart && !registered[voter] && voter!=address(0),"registration");
        registered[voter]=true; emit Registered(voter);
    }
    function signedBy(string memory action,bytes32 payload,bytes calldata sig) public view returns(address) {
        require(sig.length==65,"signature");
        bytes32 r; bytes32 s; uint8 v;
        assembly {r:=calldataload(sig.offset) s:=calldataload(add(sig.offset,32)) v:=byte(0,calldataload(add(sig.offset,64)))}
        bytes32 digest=keccak256(abi.encode(block.chainid,address(this),electionId,definition,action,payload));
        return ecrecover(keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32",digest)),v,r,s);
    }
    function nominate(address voter,string calldata name,string calldata key,bytes calldata sig) external onlyRelay {
        bytes32 nameHash=keccak256(bytes(name));
        bytes32 keyHash=keccak256(bytes(key));
        bytes32 payload=keccak256(abi.encode(nameHash,keyHash));
        require(block.timestamp>=nominationStart && block.timestamp<votingStart && candidates<3,"period");
        require(bytes(name).length>0 && bytes(name).length<=80 && bytes(key).length>0 && !names[nameHash] && !nominated[voter] && !candidateKeys[keyHash],"candidate");
        require(registered[voter] && signedBy("nominate",payload,sig)==voter,"signature");
        uint8 seat=uint8(candidates);
        names[nameHash]=true; nominated[voter]=true; candidateKeys[keyHash]=true; candidateOf[seat]=voter; candidates++;
        emit Candidate(seat,voter,name,key,sig);
    }
    function freeze(string calldata data) external onlyRelay {
        require(definition==0 && block.timestamp>=votingStart && block.timestamp<votingEnd && candidates==3,"freeze");
        definition=keccak256(bytes(data)); emit Frozen(definition,data);
    }
    modifier voting() {require(definition!=0 && block.timestamp>=votingStart && block.timestamp<votingEnd,"voting"); _;}
    function spoil(address voter,bytes32 cipher,bytes calldata sig) external onlyRelay voting {
        require(registered[voter] && signedBy("audit",cipher,sig)==voter && !unavailable[cipher],"audit");
        unavailable[cipher]=true; emit Spoiled(voter,cipher,sig);
    }
    function cast(address voter,bytes32 cipher,string calldata ballot,bytes calldata sig) external onlyRelay voting {
        bytes32 digest=keccak256(bytes(ballot));
        require(registered[voter] && signedBy("cast",digest,sig)==voter,"signature");
        require(used[voter]==0 && !unavailable[cipher],"used");
        used[voter]=digest; unavailable[cipher]=true;
        root=keccak256(abi.encode(root,voter,digest)); count++;
        emit Cast(voter,digest,cipher,ballot,sig);
    }
    function close() external onlyRelay {
        require(definition!=0 && block.timestamp>=votingEnd && closedBlock==0,"close");
        closedBlock=block.number; emit Closed(count,root);
    }
    function share(uint8 seat,string calldata data,bytes calldata sig) external onlyRelay {
        require(closedBlock!=0 && seat<3 && !contributed[seat],"share");
        require(signedBy("share",keccak256(bytes(data)),sig)==candidateOf[seat],"signature");
        contributed[seat]=true; emit Share(seat,data,sig);
    }
    function publish(string calldata data) external onlyRelay {
        require(contributed[0] && contributed[1] && contributed[2] && !published,"result");
        published=true; emit Result(data);
    }
}

