import asyncHandler from "../utils/asyncHandler.js";
import {ApiError} from "../utils/ApiError.js";
import {User} from "../models/user.model.js";
import {uploaderOnCloudinary} from "../utils/cloudinary.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import jwt from "jsonwebtoken";

const generateAccessAndUserToken = async(userId) => {
    try {
        const user = await User.findById(userId)
        const accessToken = user.generateAccessToken()
        const refreshToken = user.generateRefreshToken()

        user.refreshToken = refreshToken

        await user.save({validateBeforeSave : false})

        return {accessToken, refreshToken}

    } catch (error) {
        console.error("Token generation error",error);
        throw new ApiError(500,"something went wrong while generation of access and refresh tokens")
    }
}

const registerUser = asyncHandler(async(req,res) => {
    // res.status(200).json({
    //     message : "API chal gyi oyeee"
    // })
    // collekt the user details
    // validate the given details
    // check if user already exist
    // check for image and avatar and save them in cloudinary
    // create user object and send it to db 
    // remove password and refresh token field from response
    // check for user creation
    // return res




    const {fullname, email, userName, password} = req.body
    console.log("email:", email, "username:", userName);

    //now we are going to check if user has given empty input for any field
    if(
        [fullname, email, userName, password].some((field) => 
        field?.trim() === "")
    ){
        throw new ApiError(400, "All fields are  required")
    }

    // now we will check if user already exists
    const userAlreadyExist = await User.findOne({
        $or : [{email, userName}]
    })

    if (userAlreadyExist) {
        throw new ApiError(409, "User with email or username already exist")
    }

    // now we'll check the image and avatar
    const AvatarLocalPath = req.files?.avatar?.[0]?.path;    //this .files access is exclusively given by multer whereas all other methods like .body etc. is provided by express
    const coverImageLocalPath = req.files?.coverImage?.[0]?.path;   //change: ".?" is addes after coverImage

    if (!AvatarLocalPath) {
        throw new ApiError(401, "Avatar is mandatory")
    }

    const avatar = await uploaderOnCloudinary(AvatarLocalPath)
    const converImage = await uploaderOnCloudinary(coverImageLocalPath)

    if (!avatar) {
        throw new ApiError(401, "Avatar is mandatory")
    }

    // now we'll create an object for the user and make a db entry for it

    const user = await User.create({
        fullname,
        avatar: avatar.url,
        coverImage: converImage?.url,
        userName: userName.toLowerCase(),
        email,
        password
    })

    //check if the user object is successfully stores in db
    const createdUser = await User.findById(user._id).select(
        "-password -refreshToken"         //this is to not save password and refreshToken in db
    )

    if (!createdUser) {
        throw new ApiError(501, "Something went wrong while registering the user")
    }

    // now send back the response
    return res.status(201).json(
        new ApiResponse(200, createdUser, "User registered Successfully")
    )

})


const loginUser = asyncHandler(async(req, res) => {
    // request data from user
    // authenticate using email or password
    // check for the user in db
    // check passeord
    //generate access and refresh tokens
    // send response in the form of cookies

    const {userName, email, password} = req.body
    console.log(email);

    if (!email && !password) {
        throw new ApiError(400, "username or password is required");
    }

    const user = await User.findOne({
        $or: [{email}, {password}]
    })

    if (!user) {
        throw new ApiError(404, "User does not exist")
    }

    const correctPass = await user.isPasswordCorrect(password)

    if(!correctPass){
        throw new ApiError(402, "Incorrect password")
    }

    const {accessToken, refreshToken} = await generateAccessAndUserToken(user._id)

    const loggedInUser = await User.findById(user._id).select("-password -refreshToken")

    const options = {
        httpOnly: true,
        secure : true
    }

    return res
    .status(200)
    .cookie("accessToken", accessToken,options)
    .cookie("refreshToken", refreshToken,options)
    .json(
        new ApiResponse(200,
            {
                user: loggedInUser, accessToken, refreshToken
            },
            "User logged in successfully"
        )
    )
})

const logoutUser = asyncHandler(async(req, res, next) => {
    User.findByIdAndUpdate(
        req.user._id,
        {
            $unset: {
                refreshToken : 1
            }
        },
        {
            new : true
        }
    )

    const options = {
        httpOnly: true,
        secure: true
    }

    return res.status(200)
    .clearCookie("accessToken", options)
    .clearCookie("refreshToken", options)
    .json( new ApiResponse(201, {}, "User logged out"))
})

const refreshAccessToken = asyncHandler(async(req, res) => {

    const incomingRefreshToken = req.cookies.refreshToken || req.body.refreshToken

    if(!incomingRefreshToken){
        throw new ApiError(401, "unauthorized request")
    }

    try {
        const decodedToken = jwt.verify(incomingRefreshToken, process.env.REFRESH_TOKEN_SECRET)
    
        const user = await User.findById(decodedToken._id)
    
        if(!user){
            throw new ApiError(401, "Invalid refresh token")
        }
    
        if(incomingRefreshToken !== user?.refreshToken){
            throw new ApiError(401, "Refresh token is expired or used")
        }
    
        const options ={
            httpOnly: true,
            secure: true
        }
    
        const {accessToken, newRefreshToken} = await generateAccessAndUserToken(user._id)
    
        return res
        .status(200)
        .cookies("Access Token", accessToken, options)
        .cookies("Refresh Token", newRefreshToken, options)
        .json(
            new ApiResponse(
                200,
                {accessToken, refreshToken: newRefreshToken},
                "Access token refreshed"
            )
        )
    } catch (error) {
        throw new ApiError(401, error?.message || "invalid refresh token")
    }

})


export {registerUser, loginUser, logoutUser, refreshAccessToken}